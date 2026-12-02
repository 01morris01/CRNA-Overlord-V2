"""larynx_field.py: the shape of the airway lining for build_larynx.py, as functions of position (numpy only, no Blender).

Working coordinates ("anat", millimetres) are Z-Anatomy's own, shifted so the numbers are small:
    x  toward the patient's left          y  toward the patient's back (the incisors are at about y = -90)
    Z  toward the head, Z = 0 at the level of the vocal folds (Z-Anatomy z = 1475 mm)
The patient stands in the anatomical position, as Z-Anatomy does.

WHAT IS MEASURED AND WHAT IS ASSUMED
  Measured from the Z-Anatomy cartilages (tools/props/airway/build_larynx.py prints the check): where the epiglottis leaf
  is and how wide, the arytenoid and corniculate cartilages, the inside of the thyroid angle (the anterior commissure), the
  cricoid ring, the trachea's width and its backward slope, the hyoid, the muscle on the back wall of the pharynx.
  ASSUMED (engineering and artistic, no clinical authority): every soft-tissue thickness, the shape of every fold, mound
  and recess, the tongue base (drawn where a laryngoscope blade would be holding it), all colours, and all three movements.

The lining is the zero surface of tissue(x, y, Z): negative inside tissue, positive in air."""
import numpy as np

Z0 = 1475.0                       # Z-Anatomy z (mm) of the vocal folds


def ss(a, b, x):
    """smoothstep from a to b (a > b gives a falling step)."""
    t = np.clip((x - a) / (b - a), 0.0, 1.0); return t * t * (3 - 2 * t)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k): return -smin(-a, -b, k)


def tab(Z, rows, col):
    zs = [r[0] for r in rows]; vs = [r[col] for r in rows]; return np.interp(Z, zs, vs)


def capsule(x, y, Z, a, b, r):
    ax, ay, az = a; bx, by, bz = b; dx, dy, dz = bx - ax, by - ay, bz - az; L2 = dx * dx + dy * dy + dz * dz
    t = np.clip(((x - ax) * dx + (y - ay) * dy + (Z - az) * dz) / L2, 0.0, 1.0)
    return np.sqrt((x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 + (Z - az - t * dz) ** 2) - r


def ellipsoid(x, y, Z, c, r):
    q = np.sqrt(((x - c[0]) / r[0]) ** 2 + ((y - c[1]) / r[1]) ** 2 + ((Z - c[2]) / r[2]) ** 2); return (q - 1.0) * min(r)


# ------------------------------------------------------------------------------------------------ the line of sight
# The Z-Anatomy head is in the neutral position, in which no straight line runs from the teeth to the glottis. The upper
# incisors are therefore turned HEAD_EXT degrees about a transverse axis near the atlanto-occipital joint: an ASSUMPTION
# standing in for the sniffing position (the neck's own flexion is not modelled).
HEAD_EXT = 40.0
AO_PIVOT = (8.0, 1550.0 - Z0)             # (y, Z) of that axis: read off the Z-Anatomy atlas, rounded
MOUTH_OPEN = 40.0                         # mm between the incisor edges (assumed)
SIGHT_CLEAR = 10.0                        # the line of sight passes this far below the upper incisors' edge
EYE_DIST = 300.0                          # eye to upper incisors (assumed)
GLOTTIS = (-15.5, 0.0)                    # (y, Z) of the middle of the glottis


def sight(inc_neutral):
    """inc_neutral: (y, Z) of the Z-Anatomy upper incisor edge midpoint. Returns a dict of (y, Z) points and unit vectors."""
    e = np.radians(HEAD_EXT); ry, rz = inc_neutral[0] - AO_PIVOT[0], inc_neutral[1] - AO_PIVOT[1]
    U = np.array([AO_PIVOT[0] + ry * np.cos(e) + rz * np.sin(e), AO_PIVOT[1] - ry * np.sin(e) + rz * np.cos(e)])
    down = np.array([-np.sin(e), -np.cos(e)])                     # the face's "down" after the turn: where the jaw opens to
    M = U + SIGHT_CLEAR * down; G = np.array(GLOTTIS); d = (M - G); L = np.linalg.norm(d); d /= L
    return {'upper': U, 'lower': U + MOUTH_OPEN * down, 'mouth': M, 'glottis': G, 'out': d, 'eye': G + d * (L + EYE_DIST),
            'alpha': float(np.degrees(np.arctan2(-d[0], d[1])))}


# ------------------------------------------------------------------------------------------------ the tongue base
TONGUE_SLOPE = 0.82      # the blade-held tongue runs up and forward a little more steeply than the line of sight (assumed)
VALL_Z = 20.0            # the vallecula's floor (assumed: about the level of the body of the hyoid)


def y_tongue(Z): return -31.0 - TONGUE_SLOPE * (Z - VALL_Z)


def y_ant(Z):
    """The front limit of the pharynx: the tongue base above the vallecula, the front of the piriform recesses below."""
    return -22.0 + (y_tongue(Z) + 22.0) * ss(16.5, 23.5, Z)


PW = [(-12, 0.2), (0, -0.2), (10, -0.8), (18, -2.6), (25, -3.6), (35, -4.5), (55, -7.0), (75, -8.0)]     # back wall y
PA = [(-12, 12.0), (0, 13.5), (8, 15.0), (16, 16.0), (25, 17.5), (40, 18.5), (75, 19.0)]                              # half-width


def pharynx(x, y, Z):
    """Air of the pharynx (negative inside): a rounded section per level, closed below into the two piriform recesses and,
    between them and behind the arytenoids, the shut slit of the oesophageal inlet."""
    ya = y_ant(Z); yp = tab(Z, PW, 1); a = tab(Z, PA, 1); yc = 0.5 * (ya + yp); b = 0.5 * (yp - ya); n = 3.0
    f = ((np.abs(x) / a) ** n + (np.abs(y - yc) / b) ** n) ** (1 / n) - 1.0
    f = f * np.minimum(a, b) * 0.85
    zbot = 0.5 - 5.5 * ss(8.0, 12.5, np.abs(x))
    return smax(f, zbot - Z, 1.6)


# ------------------------------------------------------------------------------------------------ the epiglottis
LEAF_HW = [(3, 0.6), (5, 1.0), (7, 2.0), (10, 4.2), (13, 6.2), (16, 7.4), (19, 8.1), (22, 8.3), (25, 8.3), (28, 8.0), (31, 7.4),
           (33.5, 6.1), (35, 4.2), (36.4, 1.4)]             # half-width by level: Z-Anatomy's leaf plus 0.5 mm of lining
LEAF_TOP = 36.4


def leaf_y(x, Z):
    """The leaf's mid-surface: it leans back 0.19 mm per mm and its edges curl backward (both read off the cartilage)."""
    return -26.4 + 0.19 * (Z - 7.0) + 3.3 * np.minimum((x / 7.8) ** 2, 1.6)


def leaf_edge(x, Z):
    """Distance (mm, positive inside the leaf's outline) from the free edge, used for the pale rim."""
    return np.minimum(tab(Z, LEAF_HW, 1) - np.abs(x), LEAF_TOP - Z)


def leaf(x, y, Z):
    t = 3.4 - 0.8 * ss(8.0, 34.0, Z); r = t / 2; hw = tab(Z, LEAF_HW, 1)
    qx = np.abs(x) - (hw - r); qy = np.abs(y - leaf_y(x, Z)) * 0.93
    d = np.sqrt(np.maximum(qx, 0) ** 2 + qy ** 2) - r
    d = np.maximum(d, Z - LEAF_TOP + 0.4)
    return np.maximum(d, 6.5 - Z)


# ------------------------------------------------------------------------------------------------ the laryngeal inlet
XV = 3.8                 # half the gap between the vocal processes with the folds apart (ASSUMED abduction: wider than the
                         # Z-Anatomy arytenoids' own place, about 2.5 mm, which the lining matches near glottis_open 0.6)
Y_AC, Y_VP, Y_PC = -22.5, -11.0, -8.3          # anterior commissure, vocal process, posterior commissure (y)
AE = [(4.4, -4.8, 8.8), (6.6, -9.5, 12.3), (7.3, -12.5, 15.2), (7.9, -16.0, 20.0), (8.0, -18.8, 25.5), (7.4, -20.2, 30.0)]
CORNICULATE = (4.4, -4.8, 8.8); CUNEIFORM = (7.3, -12.5, 15.6)
MOUND_C, MOUND_R = (5.8, -6.6, 4.0), (3.6, 3.9, 5.8)


def z_rim(y): return 8.5 + (-4.6 - y) * 1.17          # the plane of the inlet: high in front, low behind


def body(x, y, Z):
    """The solid the larynx makes inside the pharynx, below the plane of the inlet and behind the epiglottis."""
    a, b, yc, n = 9.3, 12.3, -15.2, 2.5
    f = (((np.abs(x) / a) ** n + (np.abs(y - yc) / b) ** n) ** (1 / n) - 1.0) * a * 0.9
    top = z_rim(y) - 1.5 - 6.0 * ss(-12.5, -8.5, y)             # under the folds in front; low behind, where the mounds stand
    f = np.maximum(f, (Z - top) * 0.65)
    front = leaf_y(x, Z) - 4.0 * ss(10.0, 5.0, Z)
    return np.maximum(f, front - y)


def sides(x, y, Z, fn):
    return np.minimum(fn(x, y, Z, 1.0), fn(x, y, Z, -1.0))


def mounds(x, y, Z):
    """The arytenoid mounds with the corniculate tubercles on top and the bridge of tissue between them (the floor of the
    interarytenoid notch)."""
    def one(x, y, Z, s):
        m = ellipsoid(x, y, Z, (s * MOUND_C[0], MOUND_C[1], MOUND_C[2]), MOUND_R)
        c = np.sqrt((x - s * CORNICULATE[0]) ** 2 + (y - CORNICULATE[1]) ** 2 + (Z - CORNICULATE[2]) ** 2) - 2.5
        return smin(m, c, 2.2)
    br = np.minimum(capsule(x, y, Z, (-4.5, -5.6, 2.2), (0.0, -6.0, 0.4), 2.9), capsule(x, y, Z, (4.5, -5.6, 2.2), (0.0, -6.0, 0.4), 2.9))
    return smin(sides(x, y, Z, one), br, 2.6)


def folds(x, y, Z):
    """The aryepiglottic folds with the cuneiform tubercles."""
    def one(x, y, Z, s):
        d = None
        for i in range(len(AE) - 1):
            a = (s * AE[i][0], AE[i][1], AE[i][2]); b = (s * AE[i + 1][0], AE[i + 1][1], AE[i + 1][2]); c = capsule(x, y, Z, a, b, 1.9)
            d = c if d is None else np.minimum(d, c)
        cu = np.sqrt((x - s * CUNEIFORM[0]) ** 2 + (y - CUNEIFORM[1]) ** 2 + (Z - CUNEIFORM[2]) ** 2) - 2.6
        return smin(d, cu, 1.2)
    return sides(x, y, Z, one)


def vallecula_folds(x, y, Z):
    """The median glosso-epiglottic fold (a thin ridge in the midline of the vallecula) and the two lateral ones."""
    u = np.clip((y - y_tongue(Z)) / np.maximum(leaf_y(0.0, Z) - y_tongue(Z), 1.0), 0.0, 1.0)
    top = VALL_Z + 1.0 + 5.0 * (2 * u - 1) ** 2
    med = np.maximum(np.maximum(np.abs(x) - 0.7, Z - top), np.maximum(y - leaf_y(0.0, Z), y_tongue(Z) - 3.0 - y)) * 0.8
    def lat(x, y, Z, s): return capsule(x, y, Z, (s * 7.6, -21.5, VALL_Z + 0.5), (s * 17.5, -27.5, VALL_Z + 2.0), 1.7)
    return np.minimum(med, sides(x, y, Z, lat))


# ------------------------------------------------------------------------------------------------ the lumen
# level Z: front y, back y, half-width, where the widest point is (0..1 front to back), end bluntness, how far the section is
# the triangle of the glottis rather than an egg (0..1), and that triangle's half-width at the back. The vestibular folds
# (Z 4 to 6.5) stand ~2 mm further apart than the vocal folds, so the vocal folds show from above; the ventricle is between.
TR_DRIFT = 0.225         # the trachea runs backward this many mm per mm down (measured)
LUMEN = [(40.0, -20.1, -8.5, 6.2, 0.40, 0.45, 0.0, XV), (12.0, -25.4, -8.5, 6.2, 0.42, 0.45, 0.0, XV), (8.0, -26.2, -8.5, 6.2, 0.45, 0.50, 0.2, 6.6),
         (6.4, -25.5, -8.5, 5.8, 0.50, 0.55, 0.6, 6.2), (5.0, -24.6, -8.5, 5.2, 0.55, 0.60, 0.75, 5.7), (4.1, -24.0, -8.5, 5.3, 0.55, 0.60, 0.75, 5.8),
         (3.4, -23.6, -8.5, 7.2, 0.52, 0.50, 0.5, 7.4), (1.7, -23.0, -8.5, 7.2, 0.52, 0.50, 0.5, 7.4), (1.0, -22.6, -8.4, XV, 0.50, 0.50, 1.0, XV),
         (-0.3, -22.5, -8.3, XV, 0.50, 0.50, 1.0, XV), (-2.5, -21.6, -8.0, 5.6, 0.52, 0.50, 0.62, XV), (-5.0, -20.2, -7.4, 6.3, 0.50, 0.50, 0.25, XV), (-8.0, -18.9, -6.9, 7.0, 0.50, 0.50, 0.0, XV),
         (-13.0, -17.2, -6.5, 7.6, 0.50, 0.50, 0.0, XV), (-18.0, -16.6, -6.0, 8.4, 0.56, 0.45, 0.0, XV),
         (-70.0, -16.6 + TR_DRIFT * 52, -6.0 + TR_DRIFT * 52, 8.6, 0.58, 0.42, 0.0, XV)][::-1]
RING_PITCH, RING_TOP = 3.9, -16.5


def ring(Z):
    """0..1 on the crest of a tracheal ring. The pitch is assumed; the first ring is under the cricoid."""
    return (0.5 + 0.5 * np.cos(2 * np.pi * (Z - RING_TOP) / RING_PITCH)) ** 1.5 * ss(-14.5, -17.5, Z)


def ltab(Z, col, d=0.45):
    """A lumen column by level, with the corners of the table rounded off over +-d mm."""
    return 0.25 * tab(Z - d, LUMEN, col) + 0.5 * tab(Z, LUMEN, col) + 0.25 * tab(Z + d, LUMEN, col)


def tri_width(y, ya, xv=XV):
    """Half-width of the glottis by y: a triangle from the anterior commissure to the vocal processes, then the short
    parallel-sided part between the arytenoids, rounded off at the posterior commissure."""
    w = xv * np.clip((y - ya) / (Y_VP - ya), 0.0, 1.0) ** 0.92
    back = xv * np.sqrt(np.clip(1 - ((y - (Y_PC - 1.3)) / 1.3) ** 2, 0.0, 1.0))
    return np.where(y > Y_PC - 1.3, back, w)


def lumen(x, y, Z):
    """Air inside the larynx and trachea (negative inside)."""
    ya, yp, W, tm, e, lam = (ltab(Z, c) for c in range(1, 7))
    rg = ring(Z)
    t = np.clip((y - ya) / (yp - ya), 1e-4, 1 - 1e-4); k = np.log(0.5) / np.log(tm)
    egg = W * np.sin(np.pi * t ** k) ** e
    egg = egg - 0.55 * rg * ss(0.93, 0.72, t)                       # rings in front and at the sides, not on the back wall
    w = egg * (1 - lam) + tri_width(y, ya, ltab(Z, 7)) * lam
    ya = ya + 0.5 * rg
    return np.maximum(np.maximum(np.abs(x) - w, ya - y), y - yp)


# ------------------------------------------------------------------------------------------------ everything together
def tissue(x, y, Z):
    t = smin(-pharynx(x, y, Z), body(x, y, Z), 1.5)
    t = smin(t, mounds(x, y, Z), 1.8)
    t = smax(t, -lumen(x, y, Z), 0.5)
    t = smin(t, leaf(x, y, Z), 1.4)
    t = smin(t, folds(x, y, Z), 1.6)
    t = smin(t, vallecula_folds(x, y, Z), 1.6)
    return t


def larynx_near(x, y, Z):
    """Distance to the movable upper larynx (leaf, folds, the body under them): what the epiglottis takes with it."""
    return np.minimum(np.minimum(leaf(x, y, Z), folds(x, y, Z)), body(x, y, Z))


# ------------------------------------------------------------------------------------------------ the movements
HINGE = (-25.5, 5.0)                 # (y, Z) the leaf bends about: its stalk on the thyroid cartilage, just above the folds
LEAN_FALLEN, LEAN_LIFTED = 24.0, -44.0        # degrees from the modelled (Z-Anatomy) pose: back over the inlet, forward
LEAF_STRETCH = 0.06                  # both ends of the travel are this much longer, so the middle is not too short
TONGUE_LIFT = (-7.5, -1.5)           # (y, Z) the blade carries the tongue base at full lift


def bend(x, y, Z, deg, w):
    """Rotate about the hinge by deg * w * ramp(Z), with the tip curling a little further. Returns the new (y, Z)."""
    r = ss(4.0, 15.0, Z) + 0.25 * ss(22.0, 36.0, Z) * (1.0 if deg > 0 else 0.0)
    a = np.radians(deg) * r * w; s = 1.0 + LEAF_STRETCH * np.minimum(r, 1.0) * w
    dy = (y - HINGE[0]) * s; dz = (Z - HINGE[1]) * s
    return HINGE[0] + dy * np.cos(a) + dz * np.sin(a), HINGE[1] - dy * np.sin(a) + dz * np.cos(a)


def move_epiglottis(x, y, Z, lifted):
    """Displacement (dy, dZ) from the modelled pose to the fallen (lifted=False) or lifted (lifted=True) one.
    The leaf and what lies in front of it turn about the hinge. What lies behind the leaf (the walls of the vestibule, the
    aryepiglottic folds) is carried by the leaf at its own height, less and less toward the arytenoids, which stay: the
    folds are drawn out straight rather than swung."""
    w = 1.0 - ss(0.8, 6.0, larynx_near(x, y, Z))
    back = leaf_y(x, Z) + 1.5; s = np.maximum(y - back, 0.0)                      # how far behind the leaf
    w = w * (1.0 - ss(1.0, 17.0, s)) ** 1.3
    yq = np.minimum(y, back)
    ny, nz = bend(x, yq, Z, LEAN_LIFTED if lifted else LEAN_FALLEN, w); dy = ny - yq; dz = nz - Z
    if lifted:
        wt = (1.0 - w) * (1.0 - ss(1.5, 10.0, y - y_ant(Z))) * ss(13.0, 19.0, Z)
        dy = dy + TONGUE_LIFT[0] * wt; dz = dz + TONGUE_LIFT[1] * wt
    return dy, dz


def move_glottis_closed(x, y, Z):
    """Displacement dx that brings the folds together: each half swings toward the midline about the anterior commissure,
    the arytenoid mounds travelling with the vocal processes and the notch between them closing to a crease."""
    f = np.clip((y - Y_AC) / (Y_VP - Y_AC), 0.0, 1.0); travel = (XV - 0.12) * f
    back = ss(-13.0, -9.0, y)
    lat = 1.0 - ss(4.0 + 5.5 * back, 9.0 + 4.5 * back, np.abs(x))
    hz_front = ss(-9.0, -3.0, Z) * (1.0 - 0.6 * ss(2.6, 4.4, Z)) * (1.0 - ss(6.5, 9.0, Z))
    hz_back = ss(-9.0, -3.0, Z) * (1.0 - ss(11.0, 20.0, Z))
    h = hz_front * (1 - back) + hz_back * back
    post = 1.0 - ss(-3.2, -1.6, y)                                   # the back wall of the pharynx stays
    return -np.sign(x) * np.minimum(np.abs(x) * 0.9, travel) * lat * h * post


POSTERIOR = (3.0, 3.0)               # (y, Z) the larynx is carried by pressure on the front of the neck (assumed, small)


def move_posterior(x, y, Z):
    yp = tab(Z, PW, 1); u = np.clip((y - yp - 0.4) / (-9.0 - yp), 0.0, 1.0)
    w = ss(0.0, 1.0, u)                                               # the back wall of the pharynx stays; the front moves fully
    near = 1.0 - ss(0.8, 6.0, larynx_near(x, y, Z))
    up = 1.0 - ss(18.0, 34.0, Z) * (1.0 - near)                       # the tongue and oropharynx stay
    down = 1.0 - ss(-16.0, -50.0, Z)                                  # the trachea is held lower down
    w = w * up * down
    return POSTERIOR[0] * w, POSTERIOR[1] * w


# ------------------------------------------------------------------------------------------------ colour regions
def regions(x, y, Z):
    """Masks 0..1 by vertex, in the modelled pose: what is vocal fold, epiglottis, rim, trachea, ring, recess, tongue."""
    ya = ltab(Z, 1)
    d_edge = np.abs(x) - tri_width(y, ya)
    cord = (1 - ss(-0.6, 3.2, d_edge)) * ss(-3.4, -1.2, Z) * (1 - ss(1.25, 1.75, Z)) * (1 - ss(-10.5, -8.6, y)) * ss(Y_AC - 1.2, Y_AC + 0.6, y)
    lf = 1 - ss(0.2, 1.2, leaf(x, y, Z)); lf = lf * ss(9.0, 14.0, Z)
    rim = lf * (1 - ss(0.2, 1.7, leaf_edge(x, Z)))
    inl = lumen(x, y, Z)
    trachea = ss(-12.0, -19.0, Z) * (1 - ss(0.0, 2.5, inl))
    depth = ss(-12.0, -58.0, Z)
    rg = ring(Z) * trachea * ss(0.93, 0.72, np.clip((y - ya) / (tab(Z, LUMEN, 2) - ya), 0, 1))
    ventricle = ss(1.4, 2.0, Z) * (1 - ss(3.3, 3.9, Z)) * ss(0.8, 2.2, d_edge) * (1 - ss(-9.5, -8.0, y))
    slit = (1 - ss(3.0, 7.5, Z)) * ss(-3.6, -2.4, y) * (1 - ss(9.0, 12.0, np.abs(x)))
    piri = (1 - ss(-2.0, 6.0, Z)) * ss(8.5, 11.0, np.abs(x)) * ss(0.0, 1.0, Z + 8.0)
    recess = np.clip(ventricle + slit + 0.8 * piri, 0, 1)
    tongue = (1 - ss(1.0, 5.0, y - y_ant(Z))) * ss(17.0, 23.0, Z)
    mound = 1 - ss(0.0, 1.5, mounds(x, y, Z)); mound = mound * ss(4.0, 8.0, Z)
    subgl = ss(-1.0, -4.0, Z) * (1 - ss(-12.0, -18.0, Z)) * (1 - ss(0.0, 2.5, inl))
    return {'cord': cord, 'leaf': lf, 'rim': rim, 'trachea': trachea, 'depth': depth, 'ring': rg, 'recess': recess, 'tongue': tongue,
            'mound': mound, 'subglottis': subgl}


# ------------------------------------------------------------------------------------------------ meshing
def surface_nets(fn, lo, hi, h):
    """Naive surface nets over a regular grid: one vertex in every cell the surface crosses (at the mean of the crossings
    on the cell's edges), one quad for every grid edge that changes sign. Returns (verts (n,3) float, quads (m,4) int),
    wound so that the normals point into the air (positive side)."""
    xs = np.arange(lo[0], hi[0] + h * 0.5, h, dtype=np.float32); ys = np.arange(lo[1], hi[1] + h * 0.5, h, dtype=np.float32); zs = np.arange(lo[2], hi[2] + h * 0.5, h, dtype=np.float32)
    nx, ny, nz = len(xs), len(ys), len(zs); F = np.empty((nx, ny, nz), dtype=np.float32)
    Y2, Z2 = np.meshgrid(ys, zs, indexing='ij')
    for i in range(nx): F[i] = fn(np.full_like(Y2, xs[i]), Y2, Z2)
    S = F < 0
    acc = np.zeros((nx - 1, ny - 1, nz - 1, 3), dtype=np.float32); cnt = np.zeros((nx - 1, ny - 1, nz - 1), dtype=np.float32)
    def c(di, dj, dk, A): return A[di:nx - 1 + di, dj:ny - 1 + dj, dk:nz - 1 + dk]
    for ax in range(3):
        for u in (0, 1):
            for v in (0, 1):
                a = [0, 0, 0]; b = [0, 0, 0]; o1, o2 = [k for k in range(3) if k != ax]; a[o1] = b[o1] = u; a[o2] = b[o2] = v; b[ax] = 1
                fa = c(*a, F); fb = c(*b, F); m = c(*a, S) != c(*b, S)
                t = np.where(m, fa / np.where(m, fa - fb, 1.0), 0.0)
                for k in range(3):
                    acc[..., k] += np.where(m, (a[k] + (t if k == ax else 0.0)), 0.0)
                cnt += m
    act = cnt > 0; idx = -np.ones(act.shape, dtype=np.int64); n = int(act.sum()); idx[act] = np.arange(n)
    ii, jj, kk = np.nonzero(act); p = acc[act] / cnt[act][:, None]
    verts = np.stack([xs[ii] + p[:, 0] * h, ys[jj] + p[:, 1] * h, zs[kk] + p[:, 2] * h], axis=1).astype(np.float64)
    quads = []
    # x edges: between (i, j, k) and (i + 1, j, k); the four cells around it are (i, j-1..j, k-1..k)
    m = S[:-1, 1:-1, 1:-1] != S[1:, 1:-1, 1:-1]; i, j, k = np.nonzero(m); j += 1; k += 1; ins = S[i, j, k]
    q = np.stack([idx[i, j - 1, k - 1], idx[i, j, k - 1], idx[i, j, k], idx[i, j - 1, k]], axis=1); q[~ins] = q[~ins][:, ::-1]; quads.append(q)
    m = S[1:-1, :-1, 1:-1] != S[1:-1, 1:, 1:-1]; i, j, k = np.nonzero(m); i += 1; k += 1; ins = S[i, j, k]
    q = np.stack([idx[i - 1, j, k - 1], idx[i - 1, j, k], idx[i, j, k], idx[i, j, k - 1]], axis=1); q[~ins] = q[~ins][:, ::-1]; quads.append(q)
    m = S[1:-1, 1:-1, :-1] != S[1:-1, 1:-1, 1:]; i, j, k = np.nonzero(m); i += 1; j += 1; ins = S[i, j, k]
    q = np.stack([idx[i - 1, j - 1, k], idx[i, j - 1, k], idx[i, j, k], idx[i - 1, j, k]], axis=1); q[~ins] = q[~ins][:, ::-1]; quads.append(q)
    quads = np.concatenate(quads); quads = quads[(quads >= 0).all(axis=1)]
    # orientation: make the first quad's normal agree with the gradient (toward air), flip all if not
    a, b, c3 = verts[quads[0, 0]], verts[quads[0, 1]], verts[quads[0, 2]]; nrm = np.cross(b - a, c3 - a); ctr = (a + b + c3) / 3; e = h * 0.5
    g = np.array([fn(np.array([ctr[0] + e]), np.array([ctr[1]]), np.array([ctr[2]]))[0] - fn(np.array([ctr[0] - e]), np.array([ctr[1]]), np.array([ctr[2]]))[0],
                  fn(np.array([ctr[0]]), np.array([ctr[1] + e]), np.array([ctr[2]]))[0] - fn(np.array([ctr[0]]), np.array([ctr[1] - e]), np.array([ctr[2]]))[0],
                  fn(np.array([ctr[0]]), np.array([ctr[1]]), np.array([ctr[2] + e]))[0] - fn(np.array([ctr[0]]), np.array([ctr[1]]), np.array([ctr[2] - e]))[0]])
    if np.dot(nrm, g) < 0: quads = quads[:, ::-1]
    return verts, quads
