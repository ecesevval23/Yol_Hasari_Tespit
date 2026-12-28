
from typing import Literal
from pydantic import BaseModel, Field, model_validator


class BoundingBox(BaseModel):

    x_min: float = Field(ge=0)
    y_min: float = Field(ge=0)
    x_max: float = Field(gt=0)
    y_max: float = Field(gt=0)

    @model_validator(mode="after")
    def validate_coordinates(self):

        if self.x_max <= self.x_min:
            raise ValueError("Invalid x coordinates")

        if self.y_max <= self.y_min:
            raise ValueError("Invalid y coordinates")

        return self


class Detection(BaseModel):

    class_id: int = Field(ge=0, le=3)
    class_name: Literal["D00", "D10", "D20", "D40"]
    damage_name: str
    confidence: float = Field(ge=0, le=1)
    bbox: BoundingBox

    @model_validator(mode="after")
    def validate_class_mapping(self):

        names = {
            0: ("D00", "Boyuna çatlak"),
            1: ("D10", "Enine çatlak"),
            2: ("D20", "Timsah sırtı çatlak"),
            3: ("D40", "Çukur")
        }

        if names[self.class_id] != (
            self.class_name,
            self.damage_name
        ):
            raise ValueError("Invalid class mapping")

        return self


class PredictionResponse(BaseModel):

    success: Literal[True]
    model: Literal["YOLOv8n"]
    model_version: str

    image_width: int = Field(gt=0)
    image_height: int = Field(gt=0)
    damage_count: int = Field(ge=0)

    confidence_threshold: float = Field(ge=0, le=1)

    bbox_format: Literal["xyxy"]

    bbox_coordinate_system: Literal[
        "original_image_pixels"
    ]

    inference_time_ms: float = Field(ge=0)

    detections: list[Detection]

    @model_validator(mode="after")
    def validate_prediction(self):

        if self.damage_count != len(self.detections):
            raise ValueError("Invalid damage count")

        for item in self.detections:

            if item.bbox.x_max > self.image_width:
                raise ValueError("Invalid image x boundary")

            if item.bbox.y_max > self.image_height:
                raise ValueError("Invalid image y boundary")

            if item.confidence + 1e-6 < self.confidence_threshold:
                raise ValueError("Invalid confidence threshold")

        return self


class ErrorDetail(BaseModel):

    code: str
    message: str


class ErrorResponse(BaseModel):

    success: Literal[False]
    error: ErrorDetail
