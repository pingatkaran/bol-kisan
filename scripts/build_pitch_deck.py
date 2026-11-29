from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output" / "pdf" / "bol-kisan-pitch-deck.pdf"
W, H = 960, 540
CREAM = HexColor("#F7F1E4")
PAPER = HexColor("#FFFDF7")
GREEN = HexColor("#143E29")
MID = HexColor("#225D3A")
MUTED = HexColor("#4C5D52")
YELLOW = HexColor("#F4C85B")
ORANGE = HexColor("#B75521")
LINE = HexColor("#D9D5C9")


def wrapped(c, text, x, y, width, size=16, leading=None, color=MUTED, font="Helvetica"):
    leading = leading or size * 1.25
    lines = []
    for paragraph in text.split("\n"):
        if not paragraph:
            lines.append("")
            continue
        current = ""
        for word in paragraph.split():
            candidate = f"{current} {word}".strip()
            if stringWidth(candidate, font, size) <= width:
                current = candidate
            else:
                if current:
                    lines.append(current)
                current = word
        if current:
            lines.append(current)
    c.setFont(font, size)
    c.setFillColor(color)
    for line in lines:
        c.drawString(x, y, line)
        y -= leading
    return y


def base(c, kicker, title, subtitle="", dark=False):
    c.setFillColor(GREEN if dark else CREAM)
    c.rect(0, 0, W, H, stroke=0, fill=1)
    c.setFillColor(YELLOW if dark else ORANGE)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(54, 491, kicker.upper())
    c.setFillColor(PAPER if dark else GREEN)
    c.setFont("Helvetica-Bold", 31)
    c.drawString(54, 445, title)
    if subtitle:
        wrapped(c, subtitle, 56, 414, 820, 14, color=HexColor("#DCEBDC") if dark else MUTED)


def card(c, x, y, w, h, heading, body, accent=MID):
    c.setFillColor(PAPER)
    c.setStrokeColor(LINE)
    c.roundRect(x, y, w, h, 10, stroke=1, fill=1)
    c.setFillColor(accent)
    c.setFont("Helvetica-Bold", 15)
    c.drawString(x + 16, y + h - 28, heading)
    wrapped(c, body, x + 16, y + h - 55, w - 32, 12, color=MUTED)


def add_image(c, filename, x, y, w, h):
    image = ImageReader(str(ROOT / "docs" / "screenshots" / filename))
    iw, ih = image.getSize()
    scale = min(w / iw, h / ih)
    rw, rh = iw * scale, ih * scale
    c.drawImage(image, x + (w - rw) / 2, y + (h - rh) / 2, rw, rh, mask="auto")


def footer(c, page):
    c.setFillColor(MUTED)
    c.setFont("Helvetica", 9)
    c.drawRightString(908, 24, f"Bol Kisan  |  {page}/10")


def build():
    OUT.parent.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(OUT), pagesize=(W, H), pageCompression=1)

    base(c, "Voice-first prototype", "Bol Kisan", "A clear mandi comparison after sample transport costs - spoken, reviewed, and confirmed.")
    c.setFillColor(MID); c.rect(0, 0, 22, H, stroke=0, fill=1)
    card(c, 690, 105, 205, 300, "GOLDEN EXAMPLE", "Onion - 10 quintals\nAkola net: INR 11,500\nWashim net: INR 12,500\nDifference: INR 1,000")
    c.setFillColor(MUTED); c.setFont("Helvetica", 12); c.drawString(58, 70, "Working web prototype  |  Public repository  |  Render deployment")
    footer(c, 1); c.showPage()

    base(c, "The farmer decision", "Headline price is not take-home value.", "Quantity and transport belong in the decision before a farmer chooses a mandi.")
    card(c, 54, 155, 255, 205, "TWO PRICES", "One mandi may quote less while another quotes more.", ORANGE)
    card(c, 352, 155, 255, 205, "HIDDEN COMPARISON", "Transport can reverse the apparent winner for the full lot.")
    card(c, 650, 155, 255, 205, "ONE ANSWER", "Show both calculations, the difference, and every excluded cost.")
    c.setFillColor(YELLOW); c.roundRect(220, 92, 520, 38, 8, stroke=0, fill=1)
    c.setFillColor(HexColor("#2D280D")); c.setFont("Helvetica-Bold", 12); c.drawCentredString(480, 107, "Sample estimates - never presented as live market advice.")
    footer(c, 2); c.showPage()

    base(c, "Product experience", "Speak. Review. Confirm. Compare.", "The consequential fields remain visible and editable before any recommendation.")
    add_image(c, "bol-kisan-mobile-welcome.png", 55, 48, 190, 345)
    add_image(c, "bol-kisan-review.png", 270, 48, 190, 345)
    add_image(c, "bol-kisan-confirmation.png", 485, 48, 190, 345)
    add_image(c, "bol-kisan-result.png", 700, 48, 190, 345)
    footer(c, 3); c.showPage()

    base(c, "Working prototype", "A concrete result, with arithmetic exposed.", "Golden example: 10 quintals of onion, Akola versus Washim.")
    card(c, 55, 135, 365, 245, "AKOLA", "Sample price / quintal: INR 1,200\nGross proceeds: INR 12,000\nTransport / lot: - INR 500\n\nESTIMATED NET: INR 11,500")
    card(c, 540, 135, 365, 245, "WASHIM - HIGHER", "Sample price / quintal: INR 1,350\nGross proceeds: INR 13,500\nTransport / lot: - INR 1,000\n\nESTIMATED NET: INR 12,500")
    c.setFillColor(YELLOW); c.roundRect(432, 220, 96, 65, 8, stroke=0, fill=1)
    c.setFillColor(GREEN); c.setFont("Helvetica-Bold", 15); c.drawCentredString(480, 247, "INR 1,000")
    c.setFillColor(ORANGE); c.setFont("Helvetica-Bold", 11); c.drawCentredString(480, 92, "Excludes fees, loading, quality deductions, wastage, and storage.")
    footer(c, 4); c.showPage()

    base(c, "Accessibility", "Built for low-friction, mobile-first use.", "Speech is an input option - never the only path.")
    card(c, 54, 145, 255, 225, "23 INDIAN STT LOCALES", "Automatic transcript-based switching plus manual language selection.")
    card(c, 352, 145, 255, 225, "VISIBLE FALLBACK", "Manual entry and a sample journey remain available when speech is unsupported or denied.")
    card(c, 650, 145, 255, 225, "ACCESSIBLE WORKFLOW", "Keyboard focus, associated errors, reduced motion, 44px targets, and correct screen-reader language metadata.")
    wrapped(c, "UI translation currently ships in English, Hindi, and Marathi; speech recognition choices cover 23 Indian locales.", 85, 95, 790, 12, color=MUTED)
    footer(c, 5); c.showPage()

    base(c, "Architecture", "Simple, reproducible, and explicit about boundaries.", "The default path runs without third-party voice keys; Cartesia is optional enhanced output.")
    labels = [("REACT + TYPESCRIPT", "Responsive workflow\nBrowser STT / TTS"), ("FASTAPI", "Validation\nComparison logic"), ("VERSIONED JSON", "Illustrative fixture\nNo live feed"), ("CARTESIA", "Optional Indian\nvoice synthesis")]
    for i, (head, body) in enumerate(labels):
        x = 48 + i * 230
        card(c, x, 175, 190, 190, head, body, ORANGE if i == 3 else MID)
        if i < 3:
            c.setFillColor(MID); c.setFont("Helvetica-Bold", 22); c.drawString(x + 200, 260, ">")
    c.setFillColor(HexColor("#DCEBDC")); c.roundRect(180, 92, 600, 42, 8, stroke=0, fill=1)
    c.setFillColor(GREEN); c.setFont("Helvetica-Bold", 12); c.drawCentredString(480, 108, "Docker locally  |  One service on Render  |  No account or database")
    footer(c, 6); c.showPage()

    base(c, "Trust + safety", "The prototype says what it knows - and what it does not.", "A clear boundary is part of the product, not a footer afterthought.")
    card(c, 54, 145, 255, 225, "PERSISTENT STATUS", "Every state labels the dataset as prototype sample prices, not live market data.", ORANGE)
    card(c, 352, 145, 255, 225, "NO HIDDEN ACTION", "The user reviews and explicitly confirms before the backend compares mandis.")
    card(c, 650, 145, 255, 225, "PRIVACY BY DEFAULT", "No account, database, or transcript storage. No OTP, PIN, Aadhaar, or bank details requested.")
    c.setFillColor(YELLOW); c.roundRect(210, 83, 540, 38, 8, stroke=0, fill=1)
    c.setFillColor(HexColor("#2D280D")); c.setFont("Helvetica-Bold", 12); c.drawCentredString(480, 98, "A sample calculation - not financial or trading advice.")
    footer(c, 7); c.showPage()

    base(c, "Engineering evidence", "Release gates are automated and reproducible.", "The submission build is tested locally before the deployed smoke check.")
    for i, (num, label) in enumerate([("13", "BACKEND TESTS"), ("23", "FRONTEND TESTS"), ("11", "BROWSER SCENARIOS"), ("0", "PRODUCTION AUDIT ISSUES")]):
        x = 50 + i * 225
        c.setFillColor(HexColor("#DCEBDC") if i == 2 else PAPER); c.setStrokeColor(MID if i == 2 else LINE)
        c.roundRect(x, 190, 190, 175, 10, stroke=1, fill=1)
        c.setFillColor(GREEN); c.setFont("Helvetica-Bold", 44); c.drawCentredString(x + 95, 270, num)
        c.setFillColor(MUTED); c.setFont("Helvetica-Bold", 10); c.drawCentredString(x + 95, 225, label)
    wrapped(c, "Covered: cold start, keyboard flow, WCAG scan, all locale options, permission denial, 320px mobile, landscape, tablet, stale voice callbacks, and no-key startup.", 85, 125, 790, 12, color=MUTED)
    footer(c, 8); c.showPage()

    base(c, "Honest limits", "What works today - and what needs field validation.", "Submission-ready engineering does not imply live-market readiness.")
    card(c, 55, 120, 400, 265, "WORKS NOW", "Structured comparison\nBrowser speech + manual input\n23 Indian STT locale choices\nEnglish, Hindi, Marathi UI\nOptional Cartesia output\nDocker and Render deployment")
    card(c, 505, 120, 400, 265, "NEXT VALIDATION", "Real Android microphone trials\nRegional speaker comprehension\nPermitted live-data source\nFPO / KVK / mandi touchpoints\nAccuracy and correction metrics\nBroader UI translation", ORANGE)
    c.setFillColor(ORANGE); c.setFont("Helvetica-Bold", 11); c.drawCentredString(480, 78, "No claimed traction, live prices, or field results are presented.")
    footer(c, 9); c.showPage()

    base(c, "Ready to demo", "One clear answer. Before the farmer travels.", "Bol Kisan is a working, public, voice-first prototype for transparent mandi comparison.", dark=True)
    c.setFillColor(PAPER); c.roundRect(690, 125, 205, 260, 12, stroke=0, fill=1)
    c.setFillColor(GREEN); c.setFont("Helvetica-Bold", 15); c.drawString(715, 350, "TRY THE FLOW")
    wrapped(c, "Speak or type. Review every field. Confirm explicitly. Compare the estimated nets.", 715, 315, 155, 13, color=GREEN, font="Helvetica-Bold")
    c.setFillColor(YELLOW); c.setFont("Helvetica-Bold", 11); c.drawString(58, 62, "github.com/pingatkaran/bol-kisan  |  bol-kisan.onrender.com")
    footer(c, 10); c.save()
    print(OUT)


if __name__ == "__main__":
    build()
