#uv: opencv-python
import cv2

cv2.namedWindow("preview")
vc = cv2.VideoCapture(0)  # 0 para la webcam por defecto

if vc.isOpened():
    rval, frame = vc.read()
else:
    rval = False

while rval:
    cv2.imshow("preview", frame)
    rval, frame = vc.read()
    key = cv2.waitKey(20)
    # Si se presiona ESC o se cierra la ventana con la X
    if key == 27 or cv2.getWindowProperty("preview", cv2.WND_PROP_VISIBLE) < 1:
        break

vc.release()
cv2.destroyAllWindows()
