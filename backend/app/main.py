
import os
import json
import logging
import time

from pathlib import Path
from contextlib import asynccontextmanager

os.environ["YOLO_AUTOINSTALL"] = "false"

from fastapi import FastAPI, File, UploadFile, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException
from starlette.concurrency import run_in_threadpool

from PIL import Image

from .detector import RoadDamageDetector
from .schemas import PredictionResponse, ErrorResponse
from .image_validation import (
    validate_image,
    ImageValidationError
)


ROOT = Path(__file__).resolve().parents[1]

logger = logging.getLogger(__name__)

with open(
    ROOT / "configs" / "api_config.json",
    encoding="utf-8"
) as f:
    API_CONFIG = json.load(f)

with open(
    ROOT / "configs" / "model_config.json",
    encoding="utf-8"
) as f:
    MODEL_CONFIG = json.load(f)


@asynccontextmanager
async def lifespan(app):

    detector = RoadDamageDetector(
        backend_root=ROOT,
        device=MODEL_CONFIG["default_device"]
    )

    started = time.perf_counter()

    await run_in_threadpool(
        detector.load_model
    )

    app.state.detector = detector

    if API_CONFIG["warmup_enabled"]:

        warmup_image = Image.new(
            "RGB",
            (640, 640),
            (128, 128, 128)
        )

        await run_in_threadpool(
            detector.predict,
            warmup_image
        )

    app.state.startup_time_ms = round(
        (time.perf_counter() - started) * 1000,
        3
    )

    yield

    app.state.detector = None


app = FastAPI(
    title=API_CONFIG["api_name"],
    version=API_CONFIG["api_version"],
    description=(
        "YOLOv8n tabanlı yol hasarı tespit araştırma prototipi."
    ),
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def error_response(status_code, code, message):

    return JSONResponse(
        status_code=status_code,
        content={
            "success": False,
            "error": {
                "code": code,
                "message": message
            }
        }
    )


@app.exception_handler(ImageValidationError)
async def image_error_handler(request, exc):

    return error_response(
        exc.status_code,
        exc.code,
        exc.message
    )


@app.exception_handler(RequestValidationError)
async def request_error_handler(request, exc):

    return error_response(
        422,
        "INVALID_REQUEST",
        "İstek alanları eksik veya geçersiz."
    )


@app.exception_handler(HTTPException)
async def http_error_handler(request, exc):

    return error_response(
        exc.status_code,
        "HTTP_ERROR",
        "HTTP isteği gerçekleştirilemedi."
    )


@app.exception_handler(Exception)
async def internal_error_handler(request, exc):

    logger.error(
        "Internal API error",
        exc_info=exc
    )

    return error_response(
        500,
        "INTERNAL_ERROR",
        "Görüntü işlenirken sunucu hatası oluştu."
    )


@app.get("/")
def root():

    return {
        "success": True,
        "api": API_CONFIG["api_name"],
        "api_version": API_CONFIG["api_version"],
        "model": MODEL_CONFIG["model_name"],
        "documentation": "/docs"
    }


@app.get("/health")
def health(request: Request):

    detector = getattr(
        request.app.state,
        "detector",
        None
    )

    if detector is None or not detector.is_loaded:

        return error_response(
            503,
            "MODEL_NOT_READY",
            "Model henüz hazır değil."
        )

    return {
        "success": True,
        "status": "ok",
        "model_loaded": True,
        "model": MODEL_CONFIG["model_name"],
        "model_version": MODEL_CONFIG["model_version"],
        "device": detector.device,
        "model_load_count": detector.load_count,
        "startup_time_ms": request.app.state.startup_time_ms
    }


@app.get("/classes")
def classes():

    return {
        "success": True,
        "class_count": len(MODEL_CONFIG["classes"]),
        "classes": MODEL_CONFIG["classes"]
    }


@app.post(
    "/predict",
    response_model=PredictionResponse,
    responses={
        400: {"model": ErrorResponse},
        413: {"model": ErrorResponse},
        415: {"model": ErrorResponse},
        422: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
        503: {"model": ErrorResponse}
    }
)
async def predict(
    request: Request,
    file: UploadFile = File(...)
):

    try:

        # Bellekte okunan dosya miktarini sinirla
        data = await file.read(
            API_CONFIG["max_upload_bytes"] + 1
        )

        image = await run_in_threadpool(
            validate_image,
            data,
            file.filename,
            file.content_type,
            API_CONFIG
        )

        detector = getattr(
            request.app.state,
            "detector",
            None
        )

        if detector is None or not detector.is_loaded:

            return error_response(
                503,
                "MODEL_NOT_READY",
                "Model henüz hazır değil."
            )

        result = await run_in_threadpool(
            detector.predict,
            image
        )

        return PredictionResponse.model_validate(
            result
        )

    finally:

        await file.close()
