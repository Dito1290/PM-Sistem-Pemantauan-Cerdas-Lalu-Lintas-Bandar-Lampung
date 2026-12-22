# YOLO weights

Place the chosen weights file here (default path `models/yolo.pt`, configurable
with `YOLO_MODEL_PATH`). Weights are not committed, except the team's own final
model below, and are **never downloaded automatically** by the backend.

`yolo26s_akhir.pt` (committed): YOLO26s fine-tuned on 2026-12-22 with Roboflow
data and Seribu Wajah CCTV frames. Classes: car, motorcycle, bus, truck. Use it
with `YOLO_MODEL_PATH=models/yolo26s_akhir.pt` and `YOLO_IMGSZ=512`. On a CPU
server, export it to OpenVINO first.

Proposal Tabel 20 candidates: YOLOv8n, YOLO11n, YOLO26n (COCO, not retrained).
Obtain the file from the official Ultralytics release you choose, verify its
checksum, and record the exact file + version in docs/DECISIONS.md.

On load, the worker checks that `model.names` contains `car`, `motorcycle`,
`bus` and `truck` (or the labels configured in `YOLO_CLASS_NAMES`).
