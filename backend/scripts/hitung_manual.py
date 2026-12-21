"""Hitung manual kendaraan yang melintasi satu garis pada video validasi (tahap 4).

Putar video hasil ``rekam_validasi.py`` dengan garis hitungnya tergambar, lalu tekan
tombol tepat saat roda kendaraan melewati garis. Setiap tekanan dicatat dengan waktu
videonya. Hasil ini menjadi acuan untuk menilai hitungan sistem per kendaraan
(``nilai_garis.py``). Satu kali putar = satu garis, seperti penghitung lalu lintas
manual yang menghitung satu arus.

    python scripts/hitung_manual.py C:/data/validasi/cam1_20261216_205500.mp4 --garis kiri

Tombol:
    1 2 3 4     IN  motor / mobil / bus / truk
    7 8 9 0     OUT motor / mobil / bus / truk
    z           batalkan langkah terakhir
    spasi       putar / jeda
    kiri kanan  mundur / maju 1 detik (atas bawah: kecepatan 0,25x sampai 2x)
    , .         mundur / maju 1 frame
    Esc         simpan dan keluar (setiap tanda juga langsung disimpan)

Mode koreksi (``--koreksi``, perlu <video>.<garis>.saran.csv dari
``nilai_garis.py --saran``): lintasan yang dihitung sistem tampil sebagai lingkaran
kuning di posisi kendaraannya, dan video berhenti sendiri di setiap saran.
    y           saran benar (arah dan jenis tepat): dicatat sebagai tanda
    n           saran salah: ditolak. Bila kendaraannya ada tapi jenisnya salah,
                tekan n lalu tombol angka jenis yang benar.
Kendaraan yang lewat tanpa lingkaran kuning tetap dicatat dengan tombol angka. Justru
itu bagian terpenting: tonton seluruh video, jangan hanya melompat dari saran ke saran.

Hasil: <video>.<garis>.manual.csv (kolom detik, arah, jenis), hanya berisi tanda yang
diputuskan manusia. Keputusan atas saran disimpan di <video>.<garis>.koreksi.json. Bila
file itu sudah ada, isinya dimuat lagi, jadi penghitungan bisa dilanjutkan.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import sys
import tkinter as tk

import cv2
from PIL import Image, ImageTk

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from citysight.api.public import draw_lines  # noqa: E402

KEYS = {
    "1": ("in", "motorcycle"), "2": ("in", "car"), "3": ("in", "bus"), "4": ("in", "truck"),
    "7": ("out", "motorcycle"), "8": ("out", "car"), "9": ("out", "bus"), "0": ("out", "truck"),
}
SPEEDS = [0.25, 0.5, 1.0, 1.5, 2.0]
NAMES = {"motorcycle": "motor", "car": "mobil", "bus": "bus", "truck": "truk"}
NEAR = 2.5        # seconds: a suggestion this close to the playhead can be answered with y/n
PAUSE_AFTER = 0.4  # seconds after a pending suggestion before playback stops on it
COLORS = {None: (0, 230, 255), "y": (0, 200, 0), "n": (0, 0, 255)}  # BGR: pending, accepted, rejected


class Penghitung:
    def __init__(self, video: str, line: dict, out_path: str, suggestions_path: str | None = None) -> None:
        self.cap = cv2.VideoCapture(video)
        if not self.cap.isOpened():
            sys.exit(f"Tidak bisa membuka {video}")
        self.fps = self.cap.get(cv2.CAP_PROP_FPS) or 10.0
        self.total = int(self.cap.get(cv2.CAP_PROP_FRAME_COUNT))
        self.line, self.out_path = line, out_path
        self.pos, self.playing, self.speed_i = 0, False, 2
        self.marks: list[tuple[float, str, str]] = []
        if os.path.exists(out_path):
            with open(out_path, newline="", encoding="utf-8") as f:
                self.marks = [(float(r["detik"]), r["arah"], r["jenis"]) for r in csv.DictReader(f)]
        self.history: list[tuple] = []  # undo stack for this session: ("mark", mark) or ("saran", i, mark|None)

        self.suggestions: list[dict] = []
        self.verdicts: dict[int, str] = {}  # suggestion index -> "y" / "n"
        self.stopped_at: set[int] = set()
        self.review_path = None
        if suggestions_path:
            with open(suggestions_path, newline="", encoding="utf-8") as f:
                self.suggestions = [{"t": float(r["detik"]), "dir": r["arah"], "cat": r["jenis"],
                                     "x": float(r["x"]), "y": float(r["y"])} for r in csv.DictReader(f)]
            self.review_path = out_path.replace(".manual.csv", ".koreksi.json")
            if os.path.exists(self.review_path):
                with open(self.review_path, encoding="utf-8") as f:
                    saved = json.load(f)
                # Verdicts are keyed by suggestion index, so they only fit the exact list they
                # were made on. A regenerated saran.csv would silently shift them.
                if saved.get("kunci", self.keys()) != self.keys() \
                        or saved.get("jumlah_saran") != len(self.suggestions):
                    sys.exit(f"{os.path.basename(self.review_path)} dibuat untuk daftar saran yang lain "
                             f"({saved.get('jumlah_saran')} saran, sekarang {len(self.suggestions)}). "
                             "Pindahkan atau ganti nama file itu (dan manual.csv-nya bila perlu), lalu ulangi.")
                self.verdicts = {int(k): v for k, v in saved["keputusan"].items()}
            self.source = suggestions_path

        self.flash = 0
        self.frame = None
        self.root = tk.Tk()
        mode = " (koreksi)" if self.suggestions else ""
        self.root.title(f"Hitung manual{mode}: garis {line['id']} - {os.path.basename(video)}")
        self.label = tk.Label(self.root, bg="black")
        self.label.pack()
        self.info = tk.Label(self.root, font=("Consolas", 11), justify="left", anchor="w")
        self.info.pack(fill="x")
        self.root.bind("<Key>", self.on_key)
        self.root.protocol("WM_DELETE_WINDOW", self.quit)
        self.seek(0)
        self.tick()

    def keys(self) -> list[str]:
        """Identity of the suggestion list, stored with the verdicts."""
        return [f"{s['t']:.2f}:{s['dir']}:{s['cat']}" for s in self.suggestions]

    @property
    def now(self) -> float:
        return self.pos / self.fps

    def seek(self, pos: int) -> None:
        self.pos = max(0, min(pos, self.total - 1))
        self.cap.set(cv2.CAP_PROP_POS_FRAMES, self.pos)
        ok, self.frame = self.cap.read()
        self.show()

    def step(self) -> None:
        ok, frame = self.cap.read()
        if not ok:
            self.playing = False
            return
        self.pos += 1
        self.frame = frame
        for i, s in enumerate(self.suggestions):
            if i not in self.verdicts and i not in self.stopped_at \
                    and PAUSE_AFTER <= self.now - s["t"] <= PAUSE_AFTER + 0.5:
                self.stopped_at.add(i)
                self.playing = False
        self.show()

    def active(self) -> int | None:
        """The undecided suggestion closest to the playhead, if within NEAR seconds."""
        best = min(((abs(s["t"] - self.now), i) for i, s in enumerate(self.suggestions)
                    if i not in self.verdicts), default=None)
        return best[1] if best and best[0] <= NEAR else None

    def counts(self) -> dict:
        tally = {"in": {}, "out": {}}
        for _, direction, category in self.marks:
            tally[direction][category] = tally[direction].get(category, 0) + 1
        return {self.line["id"]: tally}

    def draw_suggestions(self, image) -> None:
        h, w = image.shape[:2]
        active = self.active()
        for i, s in enumerate(self.suggestions):
            if abs(s["t"] - self.now) > NEAR:
                continue
            verdict = self.verdicts.get(i)
            color = COLORS[verdict]
            center = (round(s["x"] * w), round(s["y"] * h))
            cv2.circle(image, center, 34 if i == active else 26, color, 4 if i == active else 2, cv2.LINE_AA)
            text = {None: "?", "y": "OK", "n": "X"}[verdict] + f" {s['dir'].upper()} {NAMES[s['cat']]}"
            (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.7, 2)
            org = (max(2, min(center[0] - 40, w - tw - 4)), max(th + 4, center[1] - 40))
            cv2.putText(image, text, org, cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 0), 4, cv2.LINE_AA)
            cv2.putText(image, text, org, cv2.FONT_HERSHEY_SIMPLEX, 0.7, color, 2, cv2.LINE_AA)

    def show(self) -> None:
        if self.frame is None:
            return
        image = self.frame.copy()
        draw_lines(image, [self.line], self.counts())
        if self.suggestions:
            self.draw_suggestions(image)
        if self.flash > 0:
            cv2.rectangle(image, (0, 0), (image.shape[1] - 1, image.shape[0] - 1), (0, 255, 0), 12)
            self.flash -= 1
        rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
        self.photo = ImageTk.PhotoImage(Image.fromarray(rgb))
        self.label.configure(image=self.photo)
        last = "  ".join(f"{s:6.1f}s {d.upper()} {NAMES[c]}" for s, d, c in self.marks[-4:])
        review = ""
        if self.suggestions:
            yes = sum(v == "y" for v in self.verdicts.values())
            no = len(self.verdicts) - yes
            review = (f"\nsaran sistem: {yes} diterima, {no} ditolak, {len(self.suggestions) - len(self.verdicts)} "
                      f"belum | y benar | n salah (jenis salah: n lalu angka) | yang tanpa lingkaran: tombol angka")
        self.info.configure(text=(
            f"{self.now:6.1f} / {self.total / self.fps:.0f} dtk   {'PUTAR' if self.playing else 'JEDA '}   "
            f"kecepatan {SPEEDS[self.speed_i]}x   tanda {len(self.marks)}\n"
            f"IN 1 motor 2 mobil 3 bus 4 truk | OUT 7 motor 8 mobil 9 bus 0 truk | z batal | "
            f"spasi | kiri/kanan 1 dtk | , . 1 frame | atas/bawah kecepatan | Esc{review}\n"
            f"terakhir: {last}"))

    def save(self) -> None:
        tmp = self.out_path + ".tmp"
        with open(tmp, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["detik", "arah", "jenis"])
            for s, d, c in sorted(self.marks):
                w.writerow([f"{s:.2f}", d, c])
        os.replace(tmp, self.out_path)
        if self.review_path:
            tmp = self.review_path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump({"saran": os.path.basename(self.source), "jumlah_saran": len(self.suggestions),
                           "kunci": self.keys(),
                           "keputusan": {str(k): v for k, v in sorted(self.verdicts.items())}}, f, indent=1)
            os.replace(tmp, self.review_path)

    def decide(self, verdict: str) -> None:
        i = self.active()
        if i is None:
            return
        self.verdicts[i] = verdict
        mark = None
        if verdict == "y":
            s = self.suggestions[i]
            mark = (s["t"], s["dir"], s["cat"])
            self.marks.append(mark)
            self.flash = 2
        self.history.append(("saran", i, mark))
        self.save()

    def undo(self) -> None:
        if self.history:
            item = self.history.pop()
            if item[0] == "mark":
                self.marks.remove(item[1])
            else:
                del self.verdicts[item[1]]
                self.stopped_at.discard(item[1])
                if item[2] is not None:
                    self.marks.remove(item[2])
        elif self.marks and not self.suggestions:
            self.marks.pop()  # marks from an earlier session (plain mode only)
        self.save()

    def on_key(self, e) -> None:
        k = e.keysym
        if e.char in KEYS:
            direction, category = KEYS[e.char]
            mark = (self.now, direction, category)
            self.marks.append(mark)
            self.history.append(("mark", mark))
            self.flash = 2
            self.save()
        elif k in ("y", "Y") and self.suggestions:
            self.decide("y")
        elif k in ("n", "N") and self.suggestions:
            self.decide("n")
        elif k in ("z", "Z"):
            self.undo()
        elif k == "space":
            self.playing = not self.playing
        elif k == "Left":
            self.playing = False
            self.seek(self.pos - round(self.fps))
        elif k == "Right":
            self.playing = False
            self.seek(self.pos + round(self.fps))
        elif k == "comma":
            self.playing = False
            self.seek(self.pos - 1)
        elif k == "period":
            self.playing = False
            self.seek(self.pos + 1)
        elif k == "Up":
            self.speed_i = min(self.speed_i + 1, len(SPEEDS) - 1)
        elif k == "Down":
            self.speed_i = max(self.speed_i - 1, 0)
        elif k == "Escape":
            self.quit()
            return
        self.show()

    def tick(self) -> None:
        if self.playing:
            self.step()
        self.root.after(max(1, round(1000 / (self.fps * SPEEDS[self.speed_i]))), self.tick)

    def quit(self) -> None:
        self.save()
        print(f"Tersimpan {len(self.marks)} tanda di {self.out_path}")
        if self.suggestions:
            left = len(self.suggestions) - len(self.verdicts)
            print(f"Saran: {len(self.verdicts)} diputuskan, {left} belum."
                  + (" Hitungan belum lengkap sampai semua saran diputuskan." if left else ""))
        self.root.destroy()


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("video")
    p.add_argument("--garis", help="id garis (wajib bila video punya lebih dari satu garis)")
    p.add_argument("--koreksi", action="store_true",
                   help="tampilkan lintasan sistem dari <video>.<garis>.saran.csv untuk diterima/ditolak")
    a = p.parse_args()
    base = os.path.splitext(a.video)[0]
    with open(base + ".garis.json", encoding="utf-8") as f:
        all_lines = json.load(f)
    lines = [ln for ln in all_lines if ln["id"] == a.garis] if a.garis else all_lines
    if len(lines) != 1:
        sys.exit("Pilih satu garis dengan --garis. Garis yang ada: " + ", ".join(ln["id"] for ln in all_lines))
    out = f"{base}.{lines[0]['id']}.manual.csv"
    suggestions = None
    if a.koreksi:
        suggestions = f"{base}.{lines[0]['id']}.saran.csv"
        if not os.path.exists(suggestions):
            sys.exit(f"Belum ada {suggestions}. Buat dulu: python scripts/nilai_garis.py {a.video} --saran "
                     "--model models/yolo.pt --imgsz 960 --fps 5")
    Penghitung(a.video, lines[0], out, suggestions).root.mainloop()


if __name__ == "__main__":
    main()
