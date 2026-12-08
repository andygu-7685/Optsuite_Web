# Matched-filter reader website integration

## Current state

The reader is copied from `Aharoni-Lab/OptiSuite/USAF_matched_filter_reader`
at commit `be92f12189fa1c00b6f4ee570a6772c0b458a8c3` into
`backend/usaf_registration/matched_filter_reader/`. Its `analyze_image()`
entry point accepts a file path and returns the upstream result, including
per-element H/V contrast, the measured resolution limit, CTF fit, pixel-size
estimate, background comparison, and notes. The existing YOLO/scanning scorer
remains the active `/api/analyses` method.

## Implementation sequence

1. **Backend method selection.** Add a validated `method` form field to
   `POST /api/analyses`, with `legacy` as the default and `matched_filter` as
   the second option. Dispatch within the existing job process pool. Keep the
   matched-filter reader at one internal worker per API job, since the API
   already runs up to two jobs in separate processes. Reject legacy-only
   `flipped` settings for matched-filter runs or hide that control in the UI.
2. **Inputs and calibration.** Add optional contrast threshold (default `0.20`),
   object-space pixel size in µm/px, and coarsest visible group. Validate these
   on the API. If pixel size is absent, use the reader's inference and show its
   identification method and any assumption. A later profile migration can
   store camera pixel pitch and objective magnification to calculate µm/px.
   Treat dark frames as a separate upload feature because they must match the
   image dimensions and camera settings.
3. **Result adapter and artifacts.** Save the full upstream result as JSON in
   the job directory and return a compact, versioned result through the API.
   Provide a token protected download route for the full reader JSON. Map
   `result` to the site's `best` and `results`
   summary, using `resolution_mm = 1 / (2 * lp_per_mm)` to match the current
   site's line-width definition. Map the upstream H/V
   Michelson contrasts into separate per-element fields; do not label them as
   the legacy scorer's `contrast_score`. Generate the reader's overlay and CTF
   plot in the job directory. Serve the overlay through the existing token
   protected route, bypassing the legacy overlay-style redraw branch for this
   method, and add a token protected CTF plot route. Record the method,
   upstream commit, local adapter hash, threshold, calibration inputs, and
   background mode in provenance.
4. **Workspace controls and results.** Add an analysis method selector near
   Input. For matched-filter mode, show threshold and optional calibration
   controls; show the measured limit, H/V contrast, fitted CTF crossing and
   uncertainty, fitted pixel size, and notes. Adapt the contrast chart to plot
   measured H/V contrast against lp/mm with a threshold line and optional fitted
   curves. Let the viewer switch between the reader overlay and CTF plot. Keep
   the existing scanline style controls for legacy runs only, since the reader
   draws a different overlay with pass/fail and detection status.
5. **Saved projects.** Add method and analysis settings to saved report metadata
   and project exports. Update `ReportsPage` to render each method's element
   columns and notes. The current report table requires a non-null best group,
   element, and frequency; decide whether to allow nulls for images where no
   element reaches the threshold before enabling saving for those runs. Existing
   saved projects should continue to render with the legacy method assumed.
6. **Verification.** Use the reader's synthetic validation cases plus a small
   fixed set of real images to check group/element, contrast, and artifact
   output. Test invalid input values, jobs with no passing element, saved report
   round trips, and the worker/memory budget with two simultaneous jobs.

## Initial API response shape

```json
{
  "method": "matched_filter",
  "schema_version": 1,
  "best": {"group": 6, "element": 1, "lp_per_mm": 64.0, "resolution_mm": 0.0078125},
  "contrast_threshold": 0.2,
  "ctf_fit": {"crossing_lp_per_mm": 190.0},
  "elements": [{"group": 6, "element": 1, "contrast_H": 0.3, "contrast_V": 0.27, "passes": true}],
  "reader_json_url": "/api/analyses/{job_id}/reader-json",
  "provenance": {}
}
```

The numbers above illustrate the contract; they are not a measured run.
