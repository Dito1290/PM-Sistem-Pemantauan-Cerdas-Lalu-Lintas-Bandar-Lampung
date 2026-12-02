# One image for api, worker, beat and ingest: same code, different command (docker-compose.yml).
FROM python:3.12-slim

# ffmpeg: HLS capture of Seribu Wajah cameras (Debian's build supports https).
# libgl1, libglib2.0-0: opencv-python, which ultralytics pulls in next to the headless build.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg libgl1 libglib2.0-0 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt requirements-ml.txt ./
# CPU-only torch first: the default wheel bundles CUDA (about 2 GB more) and the VPS has no GPU.
RUN pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu \
 && pip install --no-cache-dir -r requirements-ml.txt

COPY . .
ENV PYTHONUNBUFFERED=1
EXPOSE 5000
CMD ["gunicorn", "-k", "gthread", "--threads", "32", "-w", "2", "-b", "0.0.0.0:5000", "wsgi:app"]
