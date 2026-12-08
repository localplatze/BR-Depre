import os
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT, TA_CENTER
from reportlab.lib.pagesizes import landscape, A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUTDIR = os.path.join(ROOT, "output", "pdf")
os.makedirs(OUTDIR, exist_ok=True)
OUT = os.path.join(OUTDIR, "media-pontos-por-partida.pdf")

regular = r"C:\Windows\Fonts\arial.ttf"
bold = r"C:\Windows\Fonts\arialbd.ttf"
if os.path.exists(regular) and os.path.exists(bold):
    pdfmetrics.registerFont(TTFont("TableArial", regular))
    pdfmetrics.registerFont(TTFont("TableArial-Bold", bold))
    FONT, BOLD = "TableArial", "TableArial-Bold"
else:
    FONT, BOLD = "Helvetica", "Helvetica-Bold"

headers = ["#", "Jogador / time", "Jogos", "Pontos (sem artilheiro)",
           "Média por jogo", "Resultado correto", "Placar exato"]
data = [
    [1, "Thiago Machado · Flamengo", 20, 17, "0,850", "55,0%", "15,0%"],
    [2, "Elian Monteiro · DJARD FC", 397, 335, "0,844", "50,9%", "14,9%"],
    [3, "Markson Tavares · Fênix F.C", 495, 380, "0,768", "49,9%", "12,9%"],
    [4, "Tarlon Souza · Corinthians", 383, 294, "0,768", "49,6%", "12,5%"],
    [5, "Kleison Miranda · MIRANDA F.C", 350, 259, "0,740", "44,9%", "12,3%"],
    [6, "Kauã · Depay FC", 287, 212, "0,739", "46,7%", "10,8%"],
    [7, "Thiago Ferreira · BIRLL FC", 486, 354, "0,728", "48,8%", "11,9%"],
    [8, "Yure · BLUE lock", 264, 192, "0,727", "44,3%", "11,4%"],
    [9, "Edson Pires · FIEL MACABRA", 500, 355, "0,710", "48,8%", "11,0%"],
    [10, "Júlio César · Serpente FC", 244, 170, "0,697", "45,9%", "10,2%"],
    [11, "Elian Souza · ADM FC", 528, 367, "0,695", "47,7%", "10,2%"],
    [12, "Ageu Maia · Lula Neles F.C", 368, 255, "0,693", "48,1%", "10,1%"],
    [13, "Fabrício Soares · El-Faraó FC", 371, 252, "0,679", "46,9%", "8,9%"],
    [14, "Ian Andrade · Botafogo", 440, 288, "0,655", "43,6%", "11,4%"],
    [15, "Sérgio · perfil SE1", 203, 130, "0,640", "43,8%", "10,8%"],
    [16, "Guilherme Farias · Canoeiro FC", 454, 289, "0,637", "46,9%", "8,1%"],
    [17, "Mauricio Netto · perfil ZZ3", 94, 55, "0,585", "37,2%", "8,5%"],
    [18, "Nadson Guimarães · São Paulo", 341, 194, "0,569", "41,1%", "7,0%"],
    [19, "Carlos Freire · Vasco", 252, 143, "0,567", "41,7%", "7,5%"],
    [20, "Carlos Koide · Flamengo", 21, 8, "0,381", "33,3%", "4,8%"],
    [21, "Jonathas Modesto · São Paulo", 10, 2, "0,200", "20,0%", "0,0%"],
    [22, "Sérgio · Corinthians", 10, 0, "0,000", "20,0%", "0,0%"],
]

styles = {
    "head": ParagraphStyle("head", fontName=BOLD, fontSize=7.2, leading=8.5,
                           textColor=colors.white, alignment=TA_CENTER),
    "name": ParagraphStyle("name", fontName=FONT, fontSize=8.2, leading=10,
                           textColor=colors.HexColor("#182230"), alignment=TA_LEFT),
}
table_data = [[Paragraph(str(h), styles["head"]) for h in headers]]
for row in data:
    table_data.append([row[0], Paragraph(row[1], styles["name"]), *row[2:]])

doc = SimpleDocTemplate(OUT, pagesize=landscape(A4),
                        leftMargin=12*mm, rightMargin=12*mm,
                        topMargin=12*mm, bottomMargin=12*mm,
                        title="Média de pontos por partida")
widths = [30, 270, 55, 120, 95, 110, 90]
table = Table(table_data, colWidths=widths, repeatRows=1,
              rowHeights=[27] + [21] * len(data), hAlign="LEFT")
style_cmds = [
    ("BACKGROUND", (0,0), (-1,0), colors.HexColor("#202A38")),
    ("GRID", (0,0), (-1,-1), .35, colors.HexColor("#D6DDE6")),
    ("VALIGN", (0,0), (-1,-1), "MIDDLE"),
    ("ALIGN", (0,1), (0,-1), "CENTER"),
    ("ALIGN", (2,1), (-1,-1), "CENTER"),
    ("FONTNAME", (0,1), (-1,-1), FONT),
    ("FONTSIZE", (0,1), (-1,-1), 8.2),
    ("TEXTCOLOR", (0,1), (-1,-1), colors.HexColor("#182230")),
    ("LEFTPADDING", (0,0), (-1,-1), 6),
    ("RIGHTPADDING", (0,0), (-1,-1), 6),
    ("TOPPADDING", (0,0), (-1,-1), 2),
    ("BOTTOMPADDING", (0,0), (-1,-1), 2),
]
for i in range(1, len(table_data)):
    if i % 2 == 0:
        style_cmds.append(("BACKGROUND", (0,i), (-1,i), colors.HexColor("#F2F5F8")))
    if i == 1:
        style_cmds.append(("TEXTCOLOR", (0,i), (0,i), colors.HexColor("#B57A16")))
table.setStyle(TableStyle(style_cmds))
doc.build([table])
print(OUT)
