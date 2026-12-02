# /// script
# dependencies = [
#     "pythonnet",
# ]
# ///

# Generado por Spork → target Python

import sys
import os
import json
import math
import random
import time


if __name__ == "__main__":
    # uv: pythonnet
    import sys, clr

    clr.AddReference('System.Windows.Forms')
    clr.AddReference('System.Drawing')

    from System.Windows.Forms import *
    from System.Drawing import *

    class MainForm(Form):
        def __init__(self):
            Form.__init__(self)
            self.Text = 'Mi App'
            self.Icon = Icon.ExtractAssociatedIcon(sys.executable)
            self.ClientSize = Size(300, 100)
            self.MaximizeBox = False
            self.FormBorderStyle = FormBorderStyle.FixedSingle
            self.add_controls()

        def add_controls(self):
            button = Button()
            button.Text = 'Un botón'

            button.Size = Size(100, 50)

            x = int((self.ClientSize.Width - button.Size.Width) / 2)
            y = int((self.ClientSize.Height - button.Size.Height) / 2)

            button.Location = Point(x, y) # x e y pueden ser <float> o <int> en ironpython, pero en pythonnet tienen que ser <int>

            self.Controls.Add(button)


    if __name__ == '__main__':

        Application.EnableVisualStyles()
        Application.Run(MainForm())
