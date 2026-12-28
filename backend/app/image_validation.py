
import io
import warnings

from pathlib import Path
from PIL import Image, ImageOps


class ImageValidationError(Exception):

    def __init__(self, status_code, code, message):

        self.status_code = status_code
        self.code = code
        self.message = message

        super().__init__(message)


def validate_image(data, filename, content_type, config):

    if not data:
        raise ImageValidationError(
            400,
            "EMPTY_FILE",
            "Görüntü dosyası boş."
        )

    if len(data) > config["max_upload_bytes"]:
        raise ImageValidationError(
            413,
            "FILE_TOO_LARGE",
            "Dosya boyutu sınırı aşıldı."
        )

    mime = (
        content_type or ""
    ).split(";")[0].strip().lower()

    if mime not in config["allowed_mime_types"]:
        raise ImageValidationError(
            415,
            "UNSUPPORTED_MEDIA_TYPE",
            "Yalnızca JPEG ve PNG desteklenmektedir."
        )

    extension = Path(filename or "").suffix.lower()

    expected_formats = {
        ".jpg": "JPEG",
        ".jpeg": "JPEG",
        ".png": "PNG"
    }

    if extension not in expected_formats:
        raise ImageValidationError(
            415,
            "UNSUPPORTED_EXTENSION",
            "Dosya uzantısı desteklenmiyor."
        )

    try:

        with warnings.catch_warnings():

            warnings.simplefilter(
                "error",
                Image.DecompressionBombWarning
            )

            # Yalnizca izin verilen decoder'lari kullan
            with Image.open(
                io.BytesIO(data),
                formats=["JPEG", "PNG"]
            ) as image:

                actual_format = image.format

                if actual_format not in config["allowed_formats"]:
                    raise ImageValidationError(
                        415,
                        "UNSUPPORTED_IMAGE_FORMAT",
                        "Görüntü formatı desteklenmiyor."
                    )

                expected_mime = {
                    "JPEG": "image/jpeg",
                    "PNG": "image/png"
                }[actual_format]

                if (
                    expected_formats[extension] != actual_format
                    or mime != expected_mime
                ):
                    raise ImageValidationError(
                        415,
                        "FORMAT_MISMATCH",
                        "Dosya formatı, uzantısı veya MIME türü uyuşmuyor."
                    )

                width, height = image.size

                if (
                    min(width, height) < config["min_image_side"]
                    or max(width, height) > config["max_image_side"]
                    or width * height > config["max_image_pixels"]
                ):
                    raise ImageValidationError(
                        422,
                        "INVALID_IMAGE_DIMENSIONS",
                        "Görüntü boyutları izin verilen sınırların dışında."
                    )

                if getattr(image, "n_frames", 1) != 1:
                    raise ImageValidationError(
                        415,
                        "ANIMATED_IMAGE",
                        "Animasyonlu görüntüler desteklenmiyor."
                    )

                image.verify()

            # verify sonrasinda yeniden ac ve decode et
            with Image.open(
                io.BytesIO(data),
                formats=["JPEG", "PNG"]
            ) as image:

                image.load()

                prepared = ImageOps.exif_transpose(
                    image
                ).convert("RGB")

                return prepared

    except ImageValidationError:
        raise

    except (
        Image.DecompressionBombError,
        Image.DecompressionBombWarning
    ):
        raise ImageValidationError(
            422,
            "IMAGE_PIXEL_LIMIT",
            "Görüntünün piksel sayısı çok yüksek."
        )

    except (OSError, ValueError, SyntaxError, EOFError):
        raise ImageValidationError(
            400,
            "INVALID_IMAGE",
            "Dosya geçerli bir görüntü değil veya bozuk."
        )
