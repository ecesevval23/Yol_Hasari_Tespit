import io
import os
import json
import math
import time
import hashlib
import threading

from pathlib import Path

import numpy as np
from PIL import Image, ImageOps


def _nms_xyxy(boxes, scores, iou_threshold):
    """Class-wise greedy NMS in pure NumPy."""
    if len(boxes) == 0:
        return []

    x1 = boxes[:, 0]
    y1 = boxes[:, 1]
    x2 = boxes[:, 2]
    y2 = boxes[:, 3]
    areas = np.maximum(0.0, x2 - x1) * np.maximum(0.0, y2 - y1)
    order = scores.argsort()[::-1]

    keep = []
    while order.size > 0:
        i = int(order[0])
        keep.append(i)
        if order.size == 1:
            break
        rest = order[1:]
        xx1 = np.maximum(x1[i], x1[rest])
        yy1 = np.maximum(y1[i], y1[rest])
        xx2 = np.minimum(x2[i], x2[rest])
        yy2 = np.minimum(y2[i], y2[rest])
        inter = np.maximum(0.0, xx2 - xx1) * np.maximum(0.0, yy2 - yy1)
        union = areas[i] + areas[rest] - inter
        iou = np.where(union > 0.0, inter / union, 0.0)
        order = rest[iou <= iou_threshold]

    return keep


class RoadDamageDetector:
    """Yol hasari tespit modeli ve tahmin servisi.

    Varsayilan mod: PyTorch / Ultralytics (`yolov8n_best_final.pt`).
    Bulut modu (`USE_ONNX=1`): Hafif ONNX Runtime (`yolov8n_best_final.onnx`, ~150 MB RAM).
    """

    def __init__(self, backend_root=None, device=None, use_onnx=None):

        self.backend_root = (
            Path(backend_root)
            if backend_root is not None
            else Path(__file__).resolve().parents[1]
        )

        config_path = (
            self.backend_root / "configs" / "model_config.json"
        )

        with open(config_path, encoding="utf-8") as f:
            self.config = json.load(f)

        self.model_path = (
            self.backend_root / self.config["model_path"]
        )
        self.onnx_model_path = self.model_path.with_suffix(".onnx")

        if use_onnx is None:
            env_val = os.getenv("USE_ONNX", "0").strip().lower()
            self.use_onnx = env_val in ("1", "true", "yes")
        else:
            self.use_onnx = bool(use_onnx)

        self.device = (
            device or self.config["default_device"]
        )

        self.class_info = {
            int(item["class_id"]): item
            for item in self.config["classes"]
        }

        self.expected_names = {
            class_id: item["class_name"]
            for class_id, item in self.class_info.items()
        }

        self._lock = threading.RLock()
        self._model = None
        self._onnx_session = None
        self._onnx_input_name = None
        self._load_count = 0

    @staticmethod
    def sha256_file(path):

        sha = hashlib.sha256()

        with open(path, "rb") as f:
            for chunk in iter(
                lambda: f.read(4 * 1024 * 1024), b""
            ):
                sha.update(chunk)

        return sha.hexdigest()

    @property
    def load_count(self):
        return self._load_count

    @property
    def is_loaded(self):
        return (
            self._onnx_session is not None
            if self.use_onnx
            else self._model is not None
        )

    def load_model(self):

        with self._lock:

            if self.use_onnx:
                if self._onnx_session is not None:
                    return self._onnx_session

                if not self.onnx_model_path.is_file():
                    raise FileNotFoundError(
                        "ONNX model dosyasi bulunamadi."
                    )

                import onnxruntime as ort

                sess_options = ort.SessionOptions()
                sess_options.intra_op_num_threads = int(
                    os.getenv("ORT_THREADS", "2")
                )
                session = ort.InferenceSession(
                    str(self.onnx_model_path),
                    sess_options=sess_options,
                    providers=["CPUExecutionProvider"],
                )
                self._onnx_session = session
                self._onnx_input_name = session.get_inputs()[0].name
                self._load_count += 1
                return self._onnx_session

            if self._model is not None:
                return self._model

            if not self.model_path.is_file():
                raise FileNotFoundError(
                    "Model dosyasi bulunamadi."
                )

            if (
                self.sha256_file(self.model_path)
                != self.config["model_sha256"]
            ):
                raise RuntimeError(
                    "Model SHA256 dogrulamasi basarisiz."
                )

            from ultralytics import YOLO

            model = YOLO(str(self.model_path))
            model.to(self.device)

            if model.task != "detect":
                raise RuntimeError(
                    "Model gorevi detection degil."
                )

            if model.names != self.expected_names:
                raise RuntimeError(
                    "Model sinif eslemesi hatali."
                )

            self._model = model
            self._load_count += 1

            return self._model

    @staticmethod
    def prepare_image(image):

        if not isinstance(image, Image.Image):
            raise TypeError(
                "Girdi PIL Image nesnesi olmalidir."
            )

        prepared = ImageOps.exif_transpose(image)
        prepared = prepared.convert("RGB")

        width, height = prepared.size

        if width <= 0 or height <= 0:
            raise ValueError(
                "Goruntu boyutlari gecersiz."
            )

        return prepared

    def predict_bytes(self, image_bytes):

        if not isinstance(image_bytes, bytes):
            raise TypeError(
                "Goruntu girdisi bytes olmalidir."
            )

        if not image_bytes:
            raise ValueError(
                "Bos goruntu verisi."
            )

        with Image.open(io.BytesIO(image_bytes)) as image:
            return self.predict(image)

    def _predict_onnx(self, prepared, width, height, confidence_threshold):
        imgsz = int(self.config["image_size"])
        iou_threshold = float(self.config["nms_iou_threshold"])
        max_det = int(self.config["max_detections"])

        session = self.load_model()
        started = time.perf_counter()

        # Letterbox resize matching Ultralytics YOLOv8 preprocessing
        scale = min(imgsz / height, imgsz / width)
        new_w = max(1, int(round(width * scale)))
        new_h = max(1, int(round(height * scale)))
        pad_x = (imgsz - new_w) / 2.0
        pad_y = (imgsz - new_h) / 2.0
        pad_left = int(round(pad_x - 0.1))
        pad_top = int(round(pad_y - 0.1))

        resized = prepared.resize((new_w, new_h), Image.BILINEAR)
        canvas = Image.new("RGB", (imgsz, imgsz), (114, 114, 114))
        canvas.paste(resized, (pad_left, pad_top))

        arr = np.asarray(canvas, dtype=np.float32) / 255.0
        arr = np.transpose(arr, (2, 0, 1))[None, ...]

        outputs = session.run(None, {self._onnx_input_name: arr})
        preds = outputs[0]
        if preds.ndim == 3:
            preds = preds[0]
        # Shape: [4 + num_classes, N] -> [N, 4 + num_classes]
        preds = preds.T

        boxes_cxcywh = preds[:, :4]
        class_scores = preds[:, 4:]
        class_ids = np.argmax(class_scores, axis=1)
        scores = class_scores[np.arange(len(preds)), class_ids]

        mask = scores >= confidence_threshold
        boxes_cxcywh = boxes_cxcywh[mask]
        scores = scores[mask]
        class_ids = class_ids[mask]

        detections = []
        if len(scores) > 0:
            cx = boxes_cxcywh[:, 0]
            cy = boxes_cxcywh[:, 1]
            bw = boxes_cxcywh[:, 2]
            bh = boxes_cxcywh[:, 3]

            x1 = (cx - bw / 2.0 - pad_left) / scale
            y1 = (cy - bh / 2.0 - pad_top) / scale
            x2 = (cx + bw / 2.0 - pad_left) / scale
            y2 = (cy + bh / 2.0 - pad_top) / scale

            boxes_xyxy = np.stack([x1, y1, x2, y2], axis=1)

            # Class-aware NMS
            for cls_id in np.unique(class_ids):
                cls_mask = class_ids == cls_id
                cls_boxes = boxes_xyxy[cls_mask]
                cls_scores = scores[cls_mask]
                keep = _nms_xyxy(cls_boxes, cls_scores, iou_threshold)

                for idx in keep:
                    cid = int(cls_id)
                    if cid not in self.class_info:
                        continue
                    score = float(cls_scores[idx])
                    bx1, by1, bx2, by2 = cls_boxes[idx].tolist()
                    bx1 = max(0.0, min(float(width), bx1))
                    by1 = max(0.0, min(float(height), by1))
                    bx2 = max(0.0, min(float(width), bx2))
                    by2 = max(0.0, min(float(height), by2))
                    if bx2 <= bx1 or by2 <= by1:
                        continue
                    info = self.class_info[cid]
                    detections.append({
                        "class_id": cid,
                        "class_name": info["class_name"],
                        "damage_name": info["damage_name"],
                        "confidence": score,
                        "bbox": {
                            "x_min": float(bx1),
                            "y_min": float(by1),
                            "x_max": float(bx2),
                            "y_max": float(by2),
                        },
                    })

        detections.sort(key=lambda item: item["confidence"], reverse=True)
        detections = detections[:max_det]
        elapsed_ms = (time.perf_counter() - started) * 1000
        return detections, elapsed_ms

    def predict(self, image):

        prepared = self.prepare_image(image)
        width, height = prepared.size

        confidence_threshold = float(
            self.config["confidence_threshold"]
        )

        with self._lock:

            if self.use_onnx:
                detections, elapsed_ms = self._predict_onnx(
                    prepared, width, height, confidence_threshold
                )
            else:
                model = self.load_model()

                started = time.perf_counter()

                results = model.predict(
                    source=prepared,
                    imgsz=int(self.config["image_size"]),
                    conf=confidence_threshold,
                    iou=float(
                        self.config["nms_iou_threshold"]
                    ),
                    max_det=int(
                        self.config["max_detections"]
                    ),
                    device=self.device,
                    augment=False,
                    save=False,
                    verbose=False
                )

                if len(results) != 1:
                    raise RuntimeError(
                        "Beklenmeyen model sonuc sayisi."
                    )

                result = results[0]

                if tuple(result.orig_shape) != (height, width):
                    raise RuntimeError(
                        "Orijinal goruntu boyutu uyusmuyor."
                    )

                detections = []

                if result.boxes is not None:

                    boxes = (
                        result.boxes.xyxy.detach()
                        .cpu().tolist()
                    )

                    scores = (
                        result.boxes.conf.detach()
                        .cpu().tolist()
                    )

                    class_ids = (
                        result.boxes.cls.detach()
                        .cpu().tolist()
                    )

                    for box, score, raw_class in zip(
                        boxes, scores, class_ids
                    ):

                        class_id = int(raw_class)

                        if class_id not in self.class_info:
                            raise RuntimeError(
                                "Bilinmeyen model sinifi."
                            )

                        if not all(
                            math.isfinite(float(v))
                            for v in [*box, score]
                        ):
                            raise RuntimeError(
                                "Gecersiz tahmin degeri."
                            )

                        if not 0.0 <= score <= 1.0:
                            raise RuntimeError(
                                "Gecersiz guven skoru."
                            )

                        x1, y1, x2, y2 = box

                        x1 = max(0.0, min(float(width), x1))
                        y1 = max(0.0, min(float(height), y1))
                        x2 = max(0.0, min(float(width), x2))
                        y2 = max(0.0, min(float(height), y2))

                        if x2 <= x1 or y2 <= y1:
                            continue

                        info = self.class_info[class_id]

                        detections.append({
                            "class_id": class_id,
                            "class_name": info["class_name"],
                            "damage_name": info["damage_name"],
                            "confidence": float(score),
                            "bbox": {
                                "x_min": float(x1),
                                "y_min": float(y1),
                                "x_max": float(x2),
                                "y_max": float(y2)
                            }
                        })

                detections.sort(
                    key=lambda item: item["confidence"],
                    reverse=True
                )

                elapsed_ms = (
                    time.perf_counter() - started
                ) * 1000

        return {
            "success": True,
            "model": self.config["model_name"],
            "model_version": self.config["model_version"],
            "image_width": width,
            "image_height": height,
            "damage_count": len(detections),
            "confidence_threshold": confidence_threshold,
            "bbox_format": "xyxy",
            "bbox_coordinate_system": (
                "original_image_pixels"
            ),
            "inference_time_ms": round(elapsed_ms, 3),
            "detections": detections
        }
