import app_ui   # el diseño (se escribe solo)
from spkui import ui

@ui.on("button1")
def _():
    ui.set("textbox1", "Hola")


ui.run()