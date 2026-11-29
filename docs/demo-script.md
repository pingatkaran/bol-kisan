# Final Demo Script

The rendered submission video is `output/video/bol-kisan-demo.mp4`. It is 2 minutes 29 seconds, 1280 x 720, H.264/AAC, and uses the real application screenshots plus Cartesia narration. Rebuild it with `python3 scripts/build_demo_video.py` after regenerating the PDF.

## 0:00 to 0:25

Show the mobile-width landing screen. Explain that Bol Kisan helps compare the estimated amount left after transport and that the displayed prices are sample data.

## 0:25 to 0:50

Choose Marathi, Hindi, or English. Press the microphone and say the matching sample phrase. If browser recognition is unavailable, use the sample-question button and explain that the same review flow remains usable.

## 0:50 to 1:08

Show the transcript and extracted crop, quantity, unit, and mandis. Choose Continue. On the confirmation screen, choose Correct details once, change the quantity, return to confirmation, and approve the request.

## 1:08 to 1:48

Show the two result cards, price per quintal, gross proceeds, transport deduction, net proceeds, difference, and recommended mandi. Play the spoken result and point to the matching numbers and sample-data warning.

## 1:48 to 2:15

Choose Compare another. Briefly show the manual path and the speech-unavailable or permission-denied recovery message.

## 2:15 to 2:29

Show the repository README, architecture, automated test results, and `docker compose up --build`. State that the default flow needs no API key and that live mandi prices and field validation are future work.
