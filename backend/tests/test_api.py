
import io
import os
import json
import math

from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

os.environ["YOLO_AUTOINSTALL"] = "false"

import pytest

from PIL import Image
from fastapi.testclient import TestClient

from app.main import app
from app.schemas import PredictionResponse


ROOT = Path(__file__).resolve().parents[1]

CONFIG = json.loads(
    (ROOT / "configs" / "api_config.json")
    .read_text(encoding="utf-8")
)

MODEL_CONFIG = json.loads(
    (ROOT / "configs" / "model_config.json")
    .read_text(encoding="utf-8")
)


@pytest.fixture(scope="module")
def client():

    with TestClient(
        app,
        raise_server_exceptions=False
    ) as test_client:

        yield test_client


def make_image(
    size=(640, 640),
    image_format="PNG",
    exif=None
):

    buffer = io.BytesIO()

    image = Image.new(
        "RGB",
        size,
        (128, 128, 128)
    )

    kwargs = {}

    if exif is not None:
        kwargs["exif"] = exif

    image.save(
        buffer,
        format=image_format,
        **kwargs
    )

    return buffer.getvalue()


def upload(
    client,
    data,
    filename="image.png",
    mime="image/png"
):

    return client.post(
        "/predict",
        files={
            "file": (
                filename,
                data,
                mime
            )
        }
    )


def assert_error(response, status, code):

    assert response.status_code == status, response.text

    body = response.json()

    assert body["success"] is False
    assert body["error"]["code"] == code

    assert isinstance(
        body["error"]["message"],
        str
    )


def assert_prediction(response):

    assert response.status_code == 200, response.text

    body = response.json()

    PredictionResponse.model_validate(body)

    assert body["success"] is True

    assert (
        body["damage_count"]
        == len(body["detections"])
    )

    assert math.isfinite(
        body["inference_time_ms"]
    )

    return body


def get_real_images():

    images = sorted(
        path
        for path in (ROOT / "test_images").iterdir()
        if path.suffix.lower() in {
            ".jpg", ".jpeg"
        }
    )

    assert len(images) == 6

    return images


# ------------------------------------------------------------
# A. API TEMEL TESTLERI
# ------------------------------------------------------------

def test_root(client):

    response = client.get("/")

    assert response.status_code == 200
    assert response.json()["success"] is True


def test_health(client):

    response = client.get("/health")

    assert response.status_code == 200

    body = response.json()

    assert body["model_loaded"] is True
    assert body["device"] == "cpu"
    assert body["model_load_count"] == 1


def test_classes(client):

    response = client.get("/classes")

    assert response.status_code == 200

    body = response.json()

    assert body["class_count"] == 4
    assert body["classes"] == MODEL_CONFIG["classes"]


def test_docs(client):

    assert client.get("/docs").status_code == 200


def test_openapi(client):

    response = client.get("/openapi.json")

    assert response.status_code == 200

    paths = response.json()["paths"]

    assert "/predict" in paths
    assert "post" in paths["/predict"]

    assert (
        "multipart/form-data"
        in paths["/predict"]["post"]
        ["requestBody"]["content"]
    )


# ------------------------------------------------------------
# B. GERCEK GORUNTU TESTLERI
# ------------------------------------------------------------

@pytest.mark.parametrize(
    "image_path",
    get_real_images(),
    ids=lambda path: path.stem
)
def test_real_image(client, image_path):

    response = upload(
        client,
        image_path.read_bytes(),
        image_path.name,
        "image/jpeg"
    )

    body = assert_prediction(response)

    assert body["model"] == "YOLOv8n"

    assert body["confidence_threshold"] == 0.25


def test_valid_png(client):

    body = assert_prediction(
        upload(
            client,
            make_image()
        )
    )

    assert body["image_width"] == 640
    assert body["image_height"] == 640


def test_valid_jpeg(client):

    body = assert_prediction(
        upload(
            client,
            make_image(
                image_format="JPEG"
            ),
            "image.jpg",
            "image/jpeg"
        )
    )

    assert body["image_width"] == 640
    assert body["image_height"] == 640


# ------------------------------------------------------------
# C. HATALI ISTEK TESTLERI
# ------------------------------------------------------------

def test_empty_file(client):

    assert_error(
        upload(client, b""),
        400,
        "EMPTY_FILE"
    )


def test_invalid_image(client):

    assert_error(
        upload(client, b"not-an-image"),
        400,
        "INVALID_IMAGE"
    )


def test_invalid_mime(client):

    assert_error(
        upload(
            client,
            make_image(),
            "image.png",
            "text/plain"
        ),
        415,
        "UNSUPPORTED_MEDIA_TYPE"
    )


def test_invalid_extension(client):

    assert_error(
        upload(
            client,
            make_image(),
            "image.gif"
        ),
        415,
        "UNSUPPORTED_EXTENSION"
    )


def test_format_mismatch(client):

    assert_error(
        upload(
            client,
            make_image(),
            "image.jpg",
            "image/jpeg"
        ),
        415,
        "FORMAT_MISMATCH"
    )


def test_small_image(client):

    assert_error(
        upload(
            client,
            make_image((16, 16))
        ),
        422,
        "INVALID_IMAGE_DIMENSIONS"
    )


def test_large_side(client):

    assert_error(
        upload(
            client,
            make_image((8193, 32))
        ),
        422,
        "INVALID_IMAGE_DIMENSIONS"
    )


def test_large_file(client):

    data = b"x" * (
        CONFIG["max_upload_bytes"] + 1
    )

    assert_error(
        upload(client, data),
        413,
        "FILE_TOO_LARGE"
    )


def test_missing_file(client):

    assert_error(
        client.post("/predict"),
        422,
        "INVALID_REQUEST"
    )


def test_wrong_field_name(client):

    response = client.post(
        "/predict",
        files={
            "image": (
                "image.png",
                make_image(),
                "image/png"
            )
        }
    )

    assert_error(
        response,
        422,
        "INVALID_REQUEST"
    )


def test_unknown_endpoint(client):

    assert_error(
        client.get("/unknown-endpoint"),
        404,
        "HTTP_ERROR"
    )


def test_wrong_http_method(client):

    assert_error(
        client.get("/predict"),
        405,
        "HTTP_ERROR"
    )


# ------------------------------------------------------------
# D. GELISMIS GORUNTU KONTROLLERI
# ------------------------------------------------------------

def test_pixel_limit(client):

    # 26 milyon piksel, 8192 kenar sinirinin altinda
    data = make_image((5200, 5000))

    assert_error(
        upload(client, data),
        422,
        "INVALID_IMAGE_DIMENSIONS"
    )


def test_animated_png(client):

    buffer = io.BytesIO()

    first = Image.new(
        "RGB",
        (64, 64),
        "red"
    )

    second = Image.new(
        "RGB",
        (64, 64),
        "blue"
    )

    first.save(
        buffer,
        format="PNG",
        save_all=True,
        append_images=[second],
        duration=100,
        loop=0
    )

    assert_error(
        upload(client, buffer.getvalue()),
        415,
        "ANIMATED_IMAGE"
    )


def test_exif_orientation(client):

    exif = Image.Exif()

    # EXIF orientation 6: 90 derece saat yonu
    exif[274] = 6

    data = make_image(
        size=(320, 480),
        image_format="JPEG",
        exif=exif
    )

    body = assert_prediction(
        upload(
            client,
            data,
            "rotated.jpg",
            "image/jpeg"
        )
    )

    assert body["image_width"] == 480
    assert body["image_height"] == 320


def test_minimum_valid_dimensions(client):

    body = assert_prediction(
        upload(
            client,
            make_image((32, 32))
        )
    )

    assert body["image_width"] == 32
    assert body["image_height"] == 32


# ------------------------------------------------------------
# E. TUTARLILIK VE ES ZAMANLI ISTEKLER
# ------------------------------------------------------------

def test_repeated_prediction(client):

    path = ROOT / "test_images" / "Czech_002365.jpg"

    assert path.is_file()

    data = path.read_bytes()

    first = assert_prediction(
        upload(
            client,
            data,
            path.name,
            "image/jpeg"
        )
    )

    second = assert_prediction(
        upload(
            client,
            data,
            path.name,
            "image/jpeg"
        )
    )

    assert (
        first["damage_count"]
        == second["damage_count"]
    )

    for a, b in zip(
        first["detections"],
        second["detections"]
    ):

        assert a["class_id"] == b["class_id"]

        assert a["confidence"] == pytest.approx(
            b["confidence"],
            abs=1e-5
        )

        for key in a["bbox"]:

            assert a["bbox"][key] == pytest.approx(
                b["bbox"][key],
                abs=1e-3
            )


def test_concurrent_requests(client):

    paths = get_real_images()[:3]

    def send(path):

        return upload(
            client,
            path.read_bytes(),
            path.name,
            "image/jpeg"
        )

    with ThreadPoolExecutor(
        max_workers=3
    ) as executor:

        responses = list(
            executor.map(send, paths)
        )

    for response in responses:

        assert_prediction(response)

    health = client.get("/health").json()

    assert health["model_load_count"] == 1


def test_recovery_after_invalid_request(client):

    assert_error(
        upload(client, b""),
        400,
        "EMPTY_FILE"
    )

    assert_prediction(
        upload(client, make_image())
    )

    health = client.get("/health")

    assert health.status_code == 200

    assert health.json()["model_load_count"] == 1


def test_empty_detection_response(client):

    body = assert_prediction(
        upload(client, make_image())
    )

    # Onceki fonksiyonel testte sifir tahmin
    # uretilen yapay duz goruntu.

    assert body["damage_count"] == 0
    assert body["detections"] == []
