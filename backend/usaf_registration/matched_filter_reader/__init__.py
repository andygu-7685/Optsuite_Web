"""Matched-filter USAF reader imported from Aharoni-Lab/OptiSuite.

Upstream source: USAF_matched_filter_reader at commit
be92f12189fa1c00b6f4ee570a6772c0b458a8c3. The reader and its helper
modules are kept unchanged so future upstream updates remain easy to compare.
"""

from pathlib import Path

import numpy as np

from . import usaf_reader


def analyze_image(
    image_path: str | Path,
    *,
    contrast: float = 0.20,
    pixel_size_um: float | None = None,
    coarsest_group: int | None = None,
    dark_frame_paths: tuple[str | Path, ...] = (),
    workers: int = 1,
) -> dict:
    """Read a USAF image and return the upstream per-element result.

    One reader worker is the safe default when called from the API's existing
    process pool. Pass a higher value for standalone runs.
    """
    if not 0 < contrast < 1:
        raise ValueError("contrast must be between 0 and 1")
    if pixel_size_um is not None and pixel_size_um <= 0:
        raise ValueError("pixel_size_um must be positive")
    if workers < 1:
        raise ValueError("workers must be at least 1")

    image = usaf_reader.load_gray(Path(image_path))
    dark = None
    if dark_frame_paths:
        dark = np.mean(
            [usaf_reader.load_gray(Path(path)) for path in dark_frame_paths],
            axis=0,
        )
    return usaf_reader.analyze(
        image,
        contrast=contrast,
        pixel_size=pixel_size_um,
        group_hint=coarsest_group,
        dark_frame=dark,
        workers=workers,
        verbose=False,
    )


__all__ = ["analyze_image"]
