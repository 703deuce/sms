FROM python:3.11-slim-bookworm

# Security (secagent 2026-11-30): apt-get upgrade pulls the bookworm security fixes the base image lags on
# (zlib1g CVE-2023-45853 critical, linux-libc-dev), instead of shipping whatever the base tag froze.
RUN apt-get update && apt-get upgrade -y --no-install-recommends && apt-get install -y --no-install-recommends \
    ffmpeg libsm6 libxext6 libglib2.0-0 libegl1 libgl1 libgles2 libegl-mesa0 libgl1-mesa-dri curl build-essential \
    fontconfig ca-certificates \
    fonts-noto-core fonts-noto-cjk \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY worker/requirements-m4.txt /app/requirements.txt
RUN pip install --no-cache-dir -r requirements.txt \
    && pip install --no-cache-dir 'numpy==1.26.4'
# Security (secagent 2026-11-30): build-essential is only needed to compile wheels above. Removing it after
# pip drops gcc/libc6-dev/linux-libc-dev (1 critical + 108 high kernel-header CVEs in the image scan) from the
# runtime image. curl and the ffmpeg/GL runtime libs are installed explicitly, so --auto-remove keeps them.
RUN apt-get purge -y --auto-remove build-essential \
    && rm -rf /var/lib/apt/lists/* \
    && python -c "import torch, faster_whisper, cv2, mediapipe, skia, moderngl, resemblyzer; print('runtime imports ok', torch.__version__)"

ENV HF_HOME=/models/hf
RUN python -c "from faster_whisper import WhisperModel; WhisperModel('small.en', device='cpu', compute_type='int8', download_root='/models/whisper')"

# Kenney CC0 export SFX live under assets/sfx/ (see clips_worker/export_sfx.py).
COPY worker/assets /app/assets
COPY worker/prototype/v3 /app/v3
# Overlay the exact pinned font bundle LAST, so prototype assets cannot shadow it.
COPY worker/v3/fonts/t6 /app/v3/fonts/t6
# EP1: fonts are PINNED to the repo copies (worker/prototype/v3/fonts → /app/v3/fonts), byte-identical
# to new-app/public/fonts/clip (the editor preview's libass-wasm fonts). Was curl from GitHub master,
# which could change the export without a commit. Bookworm has no fonts-montserrat apt package.
# Pinned JP and emoji faces are shipped too; Debian Noto remains an international fallback.
# Do NOT install fonts-noto-color-emoji: NotoColorEmoji.ttf wins the canonical
# 'Noto Emoji' fc-match over the pinned monochrome NotoEmoji.ttf, breaking
# the strict byte-parity check and changing libass output.
RUN set -eux; \
    mkdir -p /usr/share/fonts/truetype/montserrat /usr/share/fonts/truetype/anton; \
    cp /app/v3/fonts/Montserrat-Black.ttf /usr/share/fonts/truetype/montserrat/Montserrat-Black.ttf; \
    cp /app/v3/fonts/Anton-Regular.ttf /usr/share/fonts/truetype/anton/Anton-Regular.ttf; \
    mkdir -p /usr/share/fonts/truetype/poppins; \
    cp /app/v3/fonts/Poppins-ExtraBold.ttf /usr/share/fonts/truetype/poppins/; \
    test -s /usr/share/fonts/truetype/poppins/Poppins-ExtraBold.ttf; \
    mkdir -p /usr/share/fonts/truetype/t6; \
    cp /app/v3/fonts/t6/*.ttf /usr/share/fonts/truetype/t6/; \
    test -s /app/v3/fonts/t6/Rubik.ttf; \
    test -s /app/v3/fonts/t6/Gabarito.ttf; \
    test -s /app/v3/fonts/t6/FiraSansCondensed-Bold.ttf; \
    test -s /app/v3/fonts/t6/DMSerifDisplay-Regular.ttf; \
    test -s /app/v3/fonts/t6/PlayfairDisplay.ttf; \
    test -s /app/v3/fonts/t6/Caveat.ttf; \
    test -s /app/v3/fonts/t6/SpaceGrotesk.ttf; \
    test -s /app/v3/fonts/t6/SpaceMono-Regular.ttf; \
    test -s /app/v3/fonts/t6/NotoSansArabic.ttf; \
    test -s /app/v3/fonts/t6/NotoSansDevanagari.ttf; \
    test -s /app/v3/fonts/t6/NotoSansThai.ttf; \
    test -s /app/v3/fonts/t6/NotoSansJP.ttf; \
    test -s /app/v3/fonts/t6/NotoEmoji.ttf; \
    fc-cache -f; \
    fc-list | grep -i montserrat | head -3; \
    fc-match -f '%{file}\n' 'Montserrat Black' | grep -q Montserrat-Black.ttf; \
    fc-match -f '%{file}\n' 'Poppins ExtraBold' | grep -q Poppins-ExtraBold.ttf; \
    fc-match -f '%{file}\n' 'Rubik' | grep -Fq 'Rubik.ttf'; \
    fc-match -f '%{file}\n' 'Gabarito' | grep -Fq 'Gabarito.ttf'; \
    fc-match -f '%{file}\n' 'Fira Sans Condensed' | grep -Fq 'FiraSansCondensed-Bold.ttf'; \
    fc-match -f '%{file}\n' 'DM Serif Display' | grep -Fq 'DMSerifDisplay-Regular.ttf'; \
    fc-match -f '%{file}\n' 'Playfair Display' | grep -Fq 'PlayfairDisplay.ttf'; \
    fc-match -f '%{file}\n' 'Caveat' | grep -Fq 'Caveat.ttf'; \
    fc-match -f '%{file}\n' 'Space Grotesk' | grep -Fq 'SpaceGrotesk.ttf'; \
    fc-match -f '%{file}\n' 'Space Mono' | grep -Fq 'SpaceMono-Regular.ttf'; \
    fc-match -f '%{file}\n' 'DejaVu Sans:bold' | grep -q DejaVuSans-Bold.ttf; \
    test -s /app/v3/fonts/Montserrat-Black.ttf; \
    test -s /app/v3/fonts/t6/Bangers.ttf; \
    mkdir -p /app/v3/fonts/intl; \
    for want in NotoSans-Regular.ttf NotoSansArabic-Regular.ttf NotoSansDevanagari-Regular.ttf NotoSansThai-Regular.ttf; do \
      src=$(find /usr/share/fonts -name "$want" 2>/dev/null | head -1); \
      test -n "$src" && cp "$src" /app/v3/fonts/intl/; \
    done; \
    cjk=$(find /usr/share/fonts -name 'NotoSansCJK-Regular.ttc' 2>/dev/null | head -1); \
    test -n "$cjk" && cp "$cjk" /app/v3/fonts/intl/NotoSansCJK.ttc; \
    for f in /app/v3/fonts/intl/*; do test -f "$f" && ln -sf "$f" /app/v3/fonts/; done; \
    test -s /app/v3/fonts/intl/NotoSansArabic-Regular.ttf; \
    test -s /app/v3/fonts/intl/NotoSansCJK.ttc
COPY worker/scripts/download-brand-google-fonts.sh /tmp/download-brand-google-fonts.sh
RUN chmod +x /tmp/download-brand-google-fonts.sh && bash /tmp/download-brand-google-fonts.sh /usr/share/fonts/truetype/transovo-brand /app/v3
# Run AFTER all brand fonts are installed, not before: system or downloaded
# duplicates must never silently outrank pinned export fonts in fontconfig.
RUN set -eu; \
    fc-cache -f; \
    cmp -s "$(fc-match -f '%{file}' 'Rubik')" "/app/v3/fonts/t6/Rubik.ttf"; \
    cmp -s "$(fc-match -f '%{file}' 'Gabarito')" "/app/v3/fonts/t6/Gabarito.ttf"; \
    cmp -s "$(fc-match -f '%{file}' 'Fira Sans Condensed')" "/app/v3/fonts/t6/FiraSansCondensed-Bold.ttf"; \
    cmp -s "$(fc-match -f '%{file}' 'DM Serif Display')" "/app/v3/fonts/t6/DMSerifDisplay-Regular.ttf"; \
    cmp -s "$(fc-match -f '%{file}' 'Playfair Display')" "/app/v3/fonts/t6/PlayfairDisplay.ttf"; \
    cmp -s "$(fc-match -f '%{file}' 'Caveat')" "/app/v3/fonts/t6/Caveat.ttf"; \
    cmp -s "$(fc-match -f '%{file}' 'Space Grotesk')" "/app/v3/fonts/t6/SpaceGrotesk.ttf"; \
    cmp -s "$(fc-match -f '%{file}' 'Space Mono')" "/app/v3/fonts/t6/SpaceMono-Regular.ttf"; \
    cmp -s "$(fc-match -f '%{file}' 'Noto Sans Arabic')" "/app/v3/fonts/t6/NotoSansArabic.ttf"; \
    cmp -s "$(fc-match -f '%{file}' 'Noto Sans Devanagari')" "/app/v3/fonts/t6/NotoSansDevanagari.ttf"; \
    cmp -s "$(fc-match -f '%{file}' 'Noto Sans Thai')" "/app/v3/fonts/t6/NotoSansThai.ttf"; \
    cmp -s "$(fc-match -f '%{file}' 'Noto Sans JP')" "/app/v3/fonts/t6/NotoSansJP.ttf"; \
    cmp -s "$(fc-match -f '%{file}' 'Noto Emoji')" "/app/v3/fonts/t6/NotoEmoji.ttf"

COPY worker/prototype /app/prototype
COPY worker/scripts/download-models.sh /tmp/download-models.sh
RUN chmod +x /tmp/download-models.sh && bash /tmp/download-models.sh /app/v3

COPY worker/prototype/v3/transcribe.py /app/transcribe.py
COPY worker/clips_worker /app/clips_worker
ENV PYTHONPATH=/app
COPY worker/scripts/download-twemoji.sh /app/scripts/download-twemoji.sh
RUN chmod +x /app/scripts/download-twemoji.sh && bash /app/scripts/download-twemoji.sh /app/assets/twemoji
COPY worker/modal_app /app/modal_app
COPY worker/scripts /app/scripts

ENV PYTHONPATH=/app
ENV CLIPS_WORKER_ROOT=/app
RUN REQUIRE_GL=1 python /app/scripts/gen_transition_shaders.py

ENV PYTHONUNBUFFERED=1
ENV ASR_MODEL=small.en
ENV SPEAKERCROP_DIR=/app/v3
ENV TRANSCRIBE_SCRIPT=/app/transcribe.py

ARG GIT_COMMIT=unknown
ENV CLIPS_WORKER_GIT_SHA=${GIT_COMMIT}
RUN echo "${GIT_COMMIT}" > /app/CLIPS_WORKER_GIT_SHA

CMD ["python", "-m", "clips_worker.main"]
