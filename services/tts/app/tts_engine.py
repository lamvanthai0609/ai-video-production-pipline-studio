import gc
import json
import math
import os
import re
import shutil
import subprocess
import sys
import uuid
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import numpy as np
import pysbd
import soundfile as sf
import torch

# Đảm bảo eSpeak NG được nạp trên Windows
espeak_path = r"C:\Program Files\eSpeak NG"
if os.path.exists(espeak_path) and espeak_path not in os.environ.get("PATH", ""):
    os.environ["PATH"] += os.pathsep + espeak_path

# Chuẩn hóa TTS_HOME để tránh Coqui TTS (trainer.io) tự động nối thêm "\tts" gây lỗi nhân đôi đường dẫn
tts_home = os.environ.get("TTS_HOME")
if tts_home:
    clean_tts_home = tts_home.rstrip(r"\/")
    if os.path.basename(clean_tts_home).lower() == "tts":
        os.environ["TTS_HOME"] = os.path.dirname(clean_tts_home)
elif os.path.exists(r"D:\model\audio\tts"):
    os.environ["TTS_HOME"] = r"D:\model\audio"

from TTS.api import TTS

try:
    from vieneu import Vieneu
    HAS_VIENEU = True
except ImportError:
    HAS_VIENEU = False

DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
SPEAKERS_CACHE_FILE = Path(__file__).resolve().parent.parent / "data" / "speakers_cache.json"

AVAILABLE_MODELS = [
    {
        "name": "vieneu/v3-turbo",
        "description": "VieNeu-TTS v3 Turbo - 48kHz Tiếng Việt tự nhiên (25+ giọng: Ngọc Huyền, Hải Đăng, Mai Anh...)",
        "is_multi_speaker": True,
        "is_multi_lingual": False,
    },
    {
        "name": "tts_models/en/vctk/vits",
        "description": "109 giọng nam/nữ tiếng Anh (chất lượng cao)",
        "is_multi_speaker": True,
        "is_multi_lingual": False,
    },
    {
        "name": "tts_models/en/ljspeech/vits",
        "description": "Giọng nữ tiếng Anh đơn giọng (nhẹ, nhanh)",
        "is_multi_speaker": False,
        "is_multi_lingual": False,
    },
    {
        "name": "tts_models/en/ljspeech/fast_pitch",
        "description": "Mô hình FastPitch tiếng Anh",
        "is_multi_speaker": False,
        "is_multi_lingual": False,
    },
    {
        "name": "tts_models/multilingual/multi-dataset/your_tts",
        "description": "Mô hình đa ngôn ngữ, hỗ trợ Voice Cloning nhẹ",
        "is_multi_speaker": True,
        "is_multi_lingual": True,
    },
    {
        "name": "tts_models/multilingual/multi-dataset/xtts_v2",
        "description": "Mô hình XTTS v2 cao cấp nhất (16+ ngôn ngữ, Voice Cloning)",
        "is_multi_speaker": True,
        "is_multi_lingual": True,
    },
]


def format_time_srt(seconds: float) -> str:
    millis = int(round((seconds % 1) * 1000))
    if millis >= 1000:
        seconds += 1
        millis = 0
    total_seconds = int(seconds)
    secs = total_seconds % 60
    mins = (total_seconds // 60) % 60
    hours = total_seconds // 3600
    return f"{hours:02d}:{mins:02d}:{secs:02d},{millis:03d}"


def parse_srt_time(time_str: str) -> float:
    """Chuyển đổi chuỗi mốc thời gian SRT (HH:MM:SS,mmm) thành giây float."""
    parts = time_str.strip().replace(",", ".").split(":")
    if len(parts) == 3:
        try:
            return float(parts[0]) * 3600 + float(parts[1]) * 60 + float(parts[2])
        except ValueError:
            return 0.0
    return 0.0


def normalize_audio_loudness(
    wav_path: str,
    target_lufs: Optional[float],
    sample_rate: int = 48000,
    true_peak: float = -1.5,
    lra: float = 11.0,
) -> bool:
    """Chuẩn hóa âm lượng file WAV theo chuẩn EBU R128 (LUFS) bằng FFmpeg loudnorm 2-pass."""
    if target_lufs is None:
        return True

    clamped_lufs = max(-30.0, min(-5.0, float(target_lufs)))
    src_path = Path(wav_path)
    tmp_wav = src_path.with_name(f"{src_path.stem}_loudnorm_{uuid.uuid4().hex[:6]}.wav")

    try:
        pass1_filter = f"loudnorm=I={clamped_lufs}:TP={true_peak}:LRA={lra}:print_format=json"
        pass1_cmd = [
            "ffmpeg", "-y", "-hide_banner",
            "-i", str(wav_path),
            "-af", pass1_filter,
            "-f", "null", "-",
        ]
        pass1_res = subprocess.run(
            pass1_cmd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )

        measured: Optional[Dict[str, str]] = None
        if pass1_res.returncode == 0 and pass1_res.stderr:
            matches = re.findall(r"\{[^{}]*\"input_i\"[^{}]*\}", pass1_res.stderr, re.DOTALL)
            if matches:
                try:
                    parsed = json.loads(matches[-1])
                    required_keys = ("input_i", "input_tp", "input_lra", "input_thresh", "target_offset")
                    if all(k in parsed and math.isfinite(float(parsed[k])) for k in required_keys):
                        measured = {k: str(parsed[k]) for k in required_keys}
                except Exception:
                    measured = None

        if measured is not None:
            pass2_filter = (
                f"loudnorm=I={clamped_lufs}:TP={true_peak}:LRA={lra}"
                f":measured_I={measured['input_i']}"
                f":measured_LRA={measured['input_lra']}"
                f":measured_TP={measured['input_tp']}"
                f":measured_thresh={measured['input_thresh']}"
                f":offset={measured['target_offset']}"
                f":linear=true"
            )
        else:
            pass2_filter = f"loudnorm=I={clamped_lufs}:TP={true_peak}:LRA={lra}"

        pass2_cmd = [
            "ffmpeg", "-y", "-hide_banner",
            "-i", str(wav_path),
            "-af", pass2_filter,
            "-ar", str(sample_rate),
            "-ac", "1",
            "-c:a", "pcm_s16le",
            str(tmp_wav),
        ]
        pass2_res = subprocess.run(
            pass2_cmd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )

        if pass2_res.returncode == 0 and tmp_wav.exists() and tmp_wav.stat().st_size > 44:
            os.replace(tmp_wav, src_path)
            return True

        print(f"[FFmpeg Loudnorm Error]: {pass2_res.stderr.strip()}")
        return False
    except Exception as e:
        print(f"[FFmpeg Loudnorm Error]: {e}")
        return False
    finally:
        if tmp_wav.exists():
            try:
                tmp_wav.unlink()
            except Exception:
                pass


def convert_wav_to_mp3(wav_path: str, mp3_path: str, bitrate: str = "128k") -> bool:
    """Nén file WAV thành MP3 bằng FFmpeg."""
    try:
        cmd = [
            "ffmpeg", "-y", "-i", str(wav_path),
            "-codec:a", "libmp3lame", "-b:a", bitrate,
            str(mp3_path)
        ]
        res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return res.returncode == 0
    except Exception as e:
        print(f"[FFmpeg Convert Error]: {e}")
        return False


def convert_mp3_to_wav(mp3_path: str, wav_path: str, sample_rate: int = 48000) -> bool:
    """Chuyển đổi MP3 sang WAV bằng FFmpeg."""
    try:
        cmd = [
            "ffmpeg", "-y", "-i", str(mp3_path),
            "-ar", str(sample_rate), "-ac", "1",
            str(wav_path)
        ]
        res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return res.returncode == 0
    except Exception as e:
        print(f"[FFmpeg Convert Error]: {e}")
        return False


def concat_mp3_files(mp3_paths: List[str], output_mp3_path: str) -> bool:
    """Ghép nhiều file MP3 thành một file MP3 duy nhất siêu nhanh qua FFmpeg Concat Demuxer."""
    if not mp3_paths:
        return False
    if len(mp3_paths) == 1:
        shutil.copy2(mp3_paths[0], output_mp3_path)
        return True

    parent_dir = Path(output_mp3_path).parent
    list_file = parent_dir / f"concat_{uuid.uuid4().hex[:8]}.txt"
    try:
        with open(list_file, "w", encoding="utf-8") as f:
            for p in mp3_paths:
                escaped = str(Path(p).resolve()).replace("'", "'\\''")
                f.write(f"file '{escaped}'\n")

        cmd = [
            "ffmpeg", "-y", "-f", "concat", "-safe", "0",
            "-i", str(list_file), "-c", "copy",
            str(output_mp3_path)
        ]
        res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return res.returncode == 0
    except Exception as e:
        print(f"[FFmpeg Concat Error]: {e}")
        return False
    finally:
        if list_file.exists():
            try:
                list_file.unlink()
            except Exception:
                pass


def get_audio_duration(file_path: str) -> float:
    """Lấy thời lượng âm thanh tính bằng giây từ file mp3 hoặc wav."""
    try:
        cmd = [
            "ffprobe", "-v", "error", "-show_entries",
            "format=duration", "-of", "default=noprint_wrappers=1:nokey=1",
            str(file_path)
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode == 0 and res.stdout.strip():
            return float(res.stdout.strip())
    except Exception:
        pass
    try:
        info = sf.info(file_path)
        return float(info.duration)
    except Exception:
        return 0.0


def group_sentences_into_chunks(sentences: List[str], chunk_size_words: int = 2500) -> List[List[str]]:
    """
    Chia danh sách câu thành các phân đoạn (chunks) dựa trên số từ ước lượng.
    Giữ nguyên ranh giới câu, không bao giờ ngắt dở câu.
    """
    chunks: List[List[str]] = []
    current_chunk: List[str] = []
    current_words = 0

    for sent in sentences:
        words_in_sent = len(sent.split())
        if current_words + words_in_sent > chunk_size_words and current_chunk:
            chunks.append(current_chunk)
            current_chunk = [sent]
            current_words = words_in_sent
        else:
            current_chunk.append(sent)
            current_words += words_in_sent

    if current_chunk:
        chunks.append(current_chunk)

    return chunks if chunks else [sentences]


class TTSEngine:
    def __init__(self):
        self.device = DEVICE
        self.loaded_models: Dict[str, Any] = {}
        print(f"[*] Khởi tạo TTS Engine trên thiết bị: {self.device.upper()}")

    def get_available_models(self) -> List[Dict[str, Any]]:
        result = []
        for m in AVAILABLE_MODELS:
            result.append({**m, "is_downloaded": m["name"] in self.loaded_models})
        return result

    def unload_other_models(self, keep_model_name: Optional[str] = None) -> None:
        """Giải phóng các model TTS không còn dùng khỏi RAM/VRAM để tránh chiếm dụng GPU."""
        keys_to_remove = [k for k in self.loaded_models.keys() if k != keep_model_name]
        if not keys_to_remove:
            return
        for k in keys_to_remove:
            print(f"[*] Giải phóng mô hình {k} khỏi bộ nhớ...")
            del self.loaded_models[k]
        gc.collect()
        if self.device == "cuda" and torch.cuda.is_available():
            torch.cuda.empty_cache()

    def load_model(self, model_name: str):
        if model_name in self.loaded_models:
            return self.loaded_models[model_name]

        # Chỉ giữ tối đa 1 model active trên GPU/RAM tại một thời điểm
        self.unload_other_models(keep_model_name=model_name)

        if model_name.startswith("vieneu"):
            if not HAS_VIENEU:
                raise ImportError("Thư viện vieneu chưa được cài đặt. Vui lòng cài đặt qua pip install vieneu.")
            print(f"[*] Nạp mô hình VieNeu-TTS ({model_name}) vào {self.device.upper()}...")
            vieneu = Vieneu(device=self.device)
            self.loaded_models[model_name] = vieneu
            print(f"[✓] Đã nạp thành công mô hình VieNeu-TTS")
            return vieneu

        print(f"[*] Nạp mô hình {model_name} vào {self.device.upper()}...")
        tts = TTS(model_name=model_name, progress_bar=False).to(self.device)
        self.loaded_models[model_name] = tts
        print(f"[✓] Đã nạp thành công mô hình {model_name}")
        return tts

    def _load_speakers_cache(self) -> Dict[str, List[str]]:
        if not SPEAKERS_CACHE_FILE.exists():
            return {}
        try:
            with open(SPEAKERS_CACHE_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data if isinstance(data, dict) else {}
        except Exception as e:
            print(f"[!] Lỗi đọc cache speakers: {e}")
            return {}

    def _save_speakers_cache(self, cache: Dict[str, List[str]]) -> None:
        try:
            SPEAKERS_CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
            with open(SPEAKERS_CACHE_FILE, "w", encoding="utf-8") as f:
                json.dump(cache, f, ensure_ascii=False, indent=2)
        except Exception as e:
            print(f"[!] Lỗi lưu cache speakers: {e}")

    def get_speakers(self, model_name: str, refresh: bool = False) -> List[str]:
        cache = self._load_speakers_cache()
        if not refresh and model_name in cache:
            return cache[model_name]

        if model_name.startswith("vieneu"):
            engine_inst = self.load_model(model_name)
            preset_voices = engine_inst.list_preset_voices()
            speakers = [voice_id for label, voice_id in preset_voices]
        else:
            tts = self.load_model(model_name)
            if not tts.is_multi_speaker or not tts.speakers:
                speakers = []
            else:
                speakers = [s.strip() for s in tts.speakers if s and s.strip()]

        cache[model_name] = speakers
        self._save_speakers_cache(cache)
        return speakers

    def split_sentences(self, text: str, language: str = "en") -> List[str]:
        lang_code = language.split("-")[0] if language else "en"
        if lang_code in ["vi", "vie"]:
            raw_sentences = re.split(r'(?<=[.!?…\n])\s+', text)
            sentences = [s.strip() for s in raw_sentences if s.strip()]
            return sentences if sentences else [text.strip()]

        try:
            seg = pysbd.Segmenter(language=lang_code, clean=False)
            sentences = seg.segment(text)
        except Exception:
            sentences = [s.strip() for s in re.split(r'(?<=[.!?])\s+', text) if s.strip()]
        return [s.strip() for s in sentences if s.strip()]

    def _synthesize_sentence_batch(
        self,
        sentences: List[str],
        output_wav_path: str,
        model_name: str,
        speaker: Optional[str] = None,
        language: Optional[str] = None,
        pause_duration: float = 0.25,
        sentence_offset: int = 0,
        time_offset: float = 0.0,
        progress_callback: Optional[Callable[[int], None]] = None,
        is_cancelled: Optional[Callable[[], bool]] = None,
    ) -> Tuple[List[str], int, float]:
        """
        Synthesizes a list of sentences directly to a WAV file on disk (streaming) and builds SRT lines.
        Avoids holding large float32 audio arrays in RAM.
        Returns: (srt_lines, sample_rate, chunk_duration)
        """
        if model_name.startswith("vieneu"):
            vieneu = self.load_model(model_name)
            sample_rate = getattr(vieneu, "sample_rate", 48_000)
            voice = speaker.strip() if speaker and speaker.strip() else "Ngọc Huyền"
            if "—" in voice:
                voice = voice.split("—")[0].replace("⭐", "").strip()

            def infer_fn(sent: str):
                return vieneu.infer(sent, voice=voice)
        else:
            tts = self.load_model(model_name)
            sample_rate = tts.synthesizer.output_sample_rate
            kwargs = {}
            if tts.is_multi_speaker and speaker:
                kwargs["speaker"] = speaker
            if tts.is_multi_lingual and language:
                kwargs["language"] = language

            def infer_fn(sent: str):
                return tts.tts(text=sent, **kwargs)

        srt_lines: List[str] = []
        current_time = time_offset
        silence_padding = np.zeros(int(sample_rate * pause_duration), dtype=np.float32)

        try:
            with sf.SoundFile(
                output_wav_path,
                mode="w",
                samplerate=sample_rate,
                channels=1,
                subtype="PCM_16",
            ) as wav_file, torch.inference_mode():
                for i, sentence in enumerate(sentences):
                    if is_cancelled and is_cancelled():
                        raise InterruptedError("Tác vụ đã bị hủy bởi người dùng.")

                    wav = infer_fn(sentence)
                    wav_arr = np.asarray(wav, dtype=np.float32)

                    duration = len(wav_arr) / sample_rate
                    start_time = current_time
                    end_time = start_time + duration

                    seq_num = sentence_offset + i + 1
                    srt_lines.append(f"{seq_num}")
                    srt_lines.append(f"{format_time_srt(start_time)} --> {format_time_srt(end_time)}")
                    srt_lines.append(sentence)
                    srt_lines.append("")

                    wav_file.write(wav_arr)
                    if i < len(sentences) - 1 and len(silence_padding) > 0:
                        wav_file.write(silence_padding)
                        current_time = end_time + pause_duration
                    else:
                        current_time = end_time

                    if progress_callback:
                        progress_callback(sentence_offset + i + 1)
        except Exception:
            try:
                Path(output_wav_path).unlink(missing_ok=True)
            except Exception:
                pass
            raise

        chunk_duration = current_time - time_offset
        return srt_lines, sample_rate, chunk_duration

    def synthesize_to_files(
        self,
        text: str,
        output_wav_path: str,
        output_srt_path: str,
        output_mp3_path: Optional[str] = None,
        model_name: str = "vieneu/v3-turbo",
        speaker: Optional[str] = None,
        language: Optional[str] = None,
        pause_duration: float = 0.25,
        enable_chunking: bool = False,
        chunk_size_words: int = 2500,
        target_lufs: Optional[float] = None,
        task_id: Optional[str] = None,
        progress_callback: Optional[Callable[[int, int, int, int], None]] = None,
        is_cancelled: Optional[Callable[[], bool]] = None,
    ) -> Tuple[float, List[Dict[str, Any]]]:
        """
        Hàm chính điều phối TTS:
        1. Nếu enable_chunking=True: Tự động chia nhỏ theo chunk, render từng phần ra MP3 checkpoint, rồi ghép lại bằng FFmpeg.
        2. Nếu enable_chunking=False: Render toàn bộ một mạch, sau đó convert sang MP3.
        Trả về: (total_duration, chunks_info_list)
        """
        sentences = self.split_sentences(text, language="vi" if model_name.startswith("vieneu") else (language or "en"))
        if not sentences:
            sentences = [text.strip()]

        total_sentences = len(sentences)
        chunks_info: List[Dict[str, Any]] = []

        # Nếu không bật chunking hoặc tổng số câu quá ngắn (dưới 1.500 từ)
        total_words = sum(len(s.split()) for s in sentences)
        if not enable_chunking or total_words < 1200:
            def single_progress(cur: int):
                if progress_callback:
                    progress_callback(cur, total_sentences, 1, 1)

            srt_lines, sample_rate, duration = self._synthesize_sentence_batch(
                sentences=sentences,
                output_wav_path=output_wav_path,
                model_name=model_name,
                speaker=speaker,
                language=language,
                pause_duration=pause_duration,
                sentence_offset=0,
                time_offset=0.0,
                progress_callback=single_progress,
                is_cancelled=is_cancelled,
            )

            # Lưu SRT
            with open(output_srt_path, "w", encoding="utf-8") as f:
                f.write("\n".join(srt_lines))

            # Chuẩn hóa Loudness nếu được cấu hình
            if target_lufs is not None:
                normalize_audio_loudness(output_wav_path, target_lufs=target_lufs, sample_rate=sample_rate)

            # Convert sang MP3 nếu có đường dẫn MP3
            if output_mp3_path:
                convert_wav_to_mp3(output_wav_path, output_mp3_path)

            chunks_info.append({
                "chunk_index": 1,
                "sentences_count": total_sentences,
                "duration_seconds": round(duration, 2),
                "status": "completed",
            })
            return duration, chunks_info

        # --- CHUNKING PIPELINE VỚI CHECKPOINT & MP3 AUTO-CONCAT ---
        chunk_groups = group_sentences_into_chunks(sentences, chunk_size_words=chunk_size_words)
        total_chunks = len(chunk_groups)
        print(f"[*] Kịch bản {total_words} từ ({total_sentences} câu) được chia thành {total_chunks} phân đoạn (chunks).")

        chunks_dir = Path(output_wav_path).parent / f"{task_id or 'tts'}_chunks"
        chunks_dir.mkdir(parents=True, exist_ok=True)

        chunk_mp3_files: List[str] = []
        master_srt_lines: List[str] = []
        cumulative_time = 0.0
        sentences_processed = 0

        for c_idx, chunk_sentences in enumerate(chunk_groups):
            if is_cancelled and is_cancelled():
                raise InterruptedError("Tác vụ đã bị hủy bởi người dùng.")

            chunk_num = c_idx + 1
            chunk_wav = chunks_dir / f"chunk_{chunk_num}.wav"
            chunk_mp3 = chunks_dir / f"chunk_{chunk_num}.mp3"
            chunk_srt = chunks_dir / f"chunk_{chunk_num}.srt"
            chunk_meta = chunks_dir / f"chunk_{chunk_num}.json"

            chunk_duration = 0.0

            # 1. Checkpoint verification: Bỏ qua nếu chunk này đã render hoàn tất trước đó
            if chunk_mp3.exists() and chunk_mp3.stat().st_size > 1000 and chunk_srt.exists() and chunk_meta.exists():
                try:
                    with open(chunk_meta, "r", encoding="utf-8") as mf:
                        meta_data = json.load(mf)
                        chunk_duration = meta_data.get("duration", 0.0)
                        cached_lufs = meta_data.get("target_lufs")

                    if cached_lufs != target_lufs:
                        raise ValueError("Mức Loudness thay đổi, cần render lại phân đoạn.")

                    # Đọc nội dung SRT đã lưu
                    with open(chunk_srt, "r", encoding="utf-8") as sf_file:
                        saved_srt = sf_file.read()
                        if saved_srt.strip():
                            master_srt_lines.append(saved_srt.strip())

                    cumulative_time += chunk_duration
                    sentences_processed += len(chunk_sentences)
                    chunk_mp3_files.append(str(chunk_mp3))

                    chunks_info.append({
                        "chunk_index": chunk_num,
                        "sentences_count": len(chunk_sentences),
                        "duration_seconds": round(chunk_duration, 2),
                        "status": "cached",
                    })

                    if progress_callback:
                        progress_callback(sentences_processed, total_sentences, chunk_num, total_chunks)

                    print(f"[✓] Phân đoạn {chunk_num}/{total_chunks} đã có sẵn (checkpoint), bỏ qua render.")
                    continue
                except Exception as ex:
                    print(f"[!] Lỗi đọc checkpoint chunk {chunk_num}, sẽ render lại: {ex}")

            # 2. Render phân đoạn mới
            def chunk_progress(cur_total: int):
                if progress_callback:
                    progress_callback(cur_total, total_sentences, chunk_num, total_chunks)

            c_srt_lines, sample_rate, c_duration = self._synthesize_sentence_batch(
                sentences=chunk_sentences,
                output_wav_path=str(chunk_wav),
                model_name=model_name,
                speaker=speaker,
                language=language,
                pause_duration=pause_duration,
                sentence_offset=sentences_processed,
                time_offset=cumulative_time,
                progress_callback=chunk_progress,
                is_cancelled=is_cancelled,
            )

            # Chuẩn hóa Loudness cho chunk trước khi nén MP3
            if target_lufs is not None:
                normalize_audio_loudness(str(chunk_wav), target_lufs=target_lufs, sample_rate=sample_rate)

            # Nén WAV thành MP3 cho chunk
            convert_wav_to_mp3(str(chunk_wav), str(chunk_mp3))

            # Xóa file WAV tạm của chunk để tiết kiệm ổ đĩa
            try:
                chunk_wav.unlink(missing_ok=True)
            except Exception:
                pass

            # Lưu SRT của chunk
            chunk_srt_text = "\n".join(c_srt_lines)
            with open(chunk_srt, "w", encoding="utf-8") as csf:
                csf.write(chunk_srt_text)

            # Lưu metadata của chunk
            with open(chunk_meta, "w", encoding="utf-8") as cmf:
                json.dump(
                    {
                        "chunk": chunk_num,
                        "duration": c_duration,
                        "sentences": len(chunk_sentences),
                        "target_lufs": target_lufs,
                    },
                    cmf,
                )

            if chunk_srt_text.strip():
                master_srt_lines.append(chunk_srt_text.strip())

            cumulative_time += c_duration
            sentences_processed += len(chunk_sentences)
            chunk_mp3_files.append(str(chunk_mp3))

            chunks_info.append({
                "chunk_index": chunk_num,
                "sentences_count": len(chunk_sentences),
                "duration_seconds": round(c_duration, 2),
                "status": "completed",
            })

            if progress_callback:
                progress_callback(sentences_processed, total_sentences, chunk_num, total_chunks)

        # 3. Ghép tất cả các chunk MP3 thành file master MP3 duy nhất
        final_mp3 = output_mp3_path if output_mp3_path else str(Path(output_wav_path).with_suffix(".mp3"))
        print(f"[*] Đang ghép nối {len(chunk_mp3_files)} phân đoạn MP3 thành file tổng...")
        concat_mp3_files(chunk_mp3_files, final_mp3)

        # Tạo file WAV từ MP3 tổng để tương thích ngược với các chức năng yêu cầu WAV
        if output_wav_path:
            convert_mp3_to_wav(final_mp3, output_wav_path)

        # Lưu master SRT
        with open(output_srt_path, "w", encoding="utf-8") as msf:
            msf.write("\n\n".join(master_srt_lines))

        print(f"[✓] Đã tạo thành công Audio ({round(cumulative_time, 1)}s) & SRT cho toàn bộ {total_chunks} phân đoạn.")
        return cumulative_time, chunks_info


engine = TTSEngine()
