#uv: pytubefix, pydub
from pytubefix import YouTube
from pydub import AudioSegment
import os

_dir = carpeta or os.path.join(os.path.expanduser("~"), "Downloads")
yt = YouTube(url)
stream = yt.streams.get_audio_only()
descargado = stream.download(output_path=_dir)
mp3 = os.path.splitext(descargado)[0] + ".mp3"
AudioSegment.from_file(descargado).export(mp3, format="mp3")
os.remove(descargado)
resultado = mp3
