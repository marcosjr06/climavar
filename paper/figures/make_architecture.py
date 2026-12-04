import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

W, H = 10.0, 5.0
fig = plt.figure(figsize=(W, H))
ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(0, W); ax.set_ylim(0, H); ax.axis("off")
GREY, EDGE, BLUE, GREEN = "#F2F2F2", "#555555", "#DDEBF7", "#E2F0D9"
FS = 11

def box(cx, cy, w, h, text, fc=GREY, bold_first=False):
    ax.add_patch(FancyBboxPatch((cx - w/2, cy - h/2), w, h,
        boxstyle="round,pad=0,rounding_size=0.12", fc=fc, ec=EDGE, lw=1.1, zorder=3))
    if bold_first and "\n" in text:
        a, b = text.split("\n", 1)
        ax.text(cx, cy + 0.12, a, ha="center", va="center", fontsize=FS, weight="bold", zorder=4)
        ax.text(cx, cy - 0.15, b, ha="center", va="center", fontsize=FS - 1, zorder=4)
    else:
        ax.text(cx, cy, text, ha="center", va="center", fontsize=FS, zorder=4)

def group(x0, y0, x1, y1, title, tx, ty, ha="left"):
    ax.add_patch(FancyBboxPatch((x0, y0), x1 - x0, y1 - y0,
        boxstyle="round,pad=0,rounding_size=0.15", fc="none", ec="#AAAAAA", lw=1.0, zorder=1))
    ax.text(tx, ty, title, ha=ha, va="center", fontsize=FS - 1, weight="bold", color="#333333", zorder=2)

def arrow(pts, dashed=False):
    xs, ys = zip(*pts)
    ls = (0, (4, 3)) if dashed else "-"
    ax.plot(xs[:-1] + (xs[-1],), ys[:-1] + (ys[-1],), color=EDGE, lw=1.2, ls=ls, zorder=2,
            solid_capstyle="butt")
    (x1, y1), (x2, y2) = pts[-2], pts[-1]
    d = ((x2 - x1)**2 + (y2 - y1)**2) ** 0.5
    tail = (x2 - (x2 - x1) * 0.12 / d, y2 - (y2 - y1) * 0.12 / d)
    ax.annotate("", xy=pts[-1], xytext=tail,
        arrowprops=dict(arrowstyle="-|>", color=EDGE, lw=1.2, mutation_scale=13,
                        shrinkA=0, shrinkB=0), zorder=2)

def label(x, y, t, ha="left"):
    ax.text(x, y, t, ha=ha, va="center", fontsize=FS - 2, color="#333333", style="italic", zorder=4)

# columns
XL, XR, XP = 1.75, 4.95, 8.3   # image path, text path, partners / GPT column
BW = 2.5; BH = 0.62

# row 1: users and partners
box((XL + XR) / 2, 4.55, XR - XL + BW, 0.72, "Website  ·  Apps  ·  Widget")
box(XP, 4.55, 2.6, 0.72, "Media partners\nGlobo · Climate Basecamp", bold_first=True)

# row 2: web application
group(0.25, 2.75, 6.45, 3.85, "Web application", (XL + XR) / 2, 3.68, ha="center")
box(XL, 3.2, BW, BH, "Image check")
box(XR, 3.2, BW, BH, "Text relay")
arrow([(XL, 4.24), (XL, 3.51)]); label(XL + 0.1, 4.04, "image / link")
arrow([(XR, 4.24), (XR, 3.51)]); label(XR + 0.1, 4.04, "text")
arrow([(XL + BW/2, 3.2), (XR - BW/2, 3.2)], dashed=True); label((XL + XR) / 2, 3.36, "caption", ha="center")

# row 3: API
box(XR, 2.0, 2.9, 0.72, "ClimaVAR API (Django, Railway)\ntext pipeline · cache · log", fc=BLUE, bold_first=True)
arrow([(XR, 2.89), (XR, 2.36)])
arrow([(XP, 4.24), (XP, 2.0), (XR + 1.45, 2.0)]); label(XP + 0.1, 3.2, "API token")

# row 4: image services and models
box(XL, 0.62, BW, 0.72, "Image services\nAI detection · provenance", bold_first=True)
arrow([(XL, 2.89), (XL, 0.98)])
group(3.3, 0.12, 9.75, 1.22, "Models", 3.42, 1.08)
box(XR, 0.6, 2.6, 0.72, "ClimateGPT\nscientific evidence", fc=GREEN, bold_first=True)
box(XP, 0.6, 2.6, 0.72, "GPT-4o-mini\nauxiliary steps · backup", bold_first=True)
arrow([(XR, 1.64), (XR, 0.96)])
arrow([(XR, 1.40), (XP, 1.40), (XP, 0.96)])

fig.savefig("architecture.pdf"); fig.savefig("/tmp/arch.png", dpi=100)
