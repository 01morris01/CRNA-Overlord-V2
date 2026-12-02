"""larynx_field.py: the shape of the airway lining for build_larynx.py, from the lips to the main bronchi, as functions of
position (numpy only, no Blender).

Working coordinates ("anat", millimetres) are Z-Anatomy's own, shifted so the numbers are small:
    x  toward the patient's left          y  toward the patient's back
    Z  toward the head, Z = 0 at the level of the vocal folds (Z-Anatomy z = 1475 mm)
The NECK (larynx, trachea, hyoid, cervical spine) stands as Z-Anatomy has it. The HEAD is turned HEAD_EXT degrees back about
the atlanto-occipital joint and the JAW is opened about JAW_PIVOT (both assumptions, see below), so three frames are in play:
    neck frame = anat;    head frame = anat with the head turn undone (Z-Anatomy's numbers for the palate and upper teeth);
    jaw frame  = head frame with the jaw opening undone (Z-Anatomy's numbers for the lower teeth).

WHAT IS MEASURED AND WHAT IS ASSUMED
  Measured from Z-Anatomy (build_larynx.py prints the checks): the laryngeal cartilages, hyoid, trachea, carina and the
  directions of the main bronchi; the incisor edges; both dental arches (tooth centres and crown heights); the hard palate's
  midline height; where the soft palate and uvula hang; the front of the cervical spine.
  ASSUMED (engineering and artistic, no clinical authority): the head turn (40 degrees) and the jaw's pivot and openings;
  every soft-tissue thickness and shape (tongue, lips, cheeks, soft palate, pillars, tonsils, epiglottis lining, folds,
  recesses, the oesophageal slit, bronchial stubs); all colours; all movements.

The lining is the zero surface of tissue(x, y, Z): negative inside tissue, positive in air. It is meshed in the MODELLED
POSE: mouth open 45 mm, tongue at rest, epiglottis as Z-Anatomy has it, vocal folds apart. build_larynx.py turns the
movements below into the exported rest shape and morph targets."""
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


def cone(x, y, Z, a, b, ra, rb):
    """A capsule whose radius runs from ra at a to rb at b."""
    ax, ay, az = a; bx, by, bz = b; dx, dy, dz = bx - ax, by - ay, bz - az; L2 = dx * dx + dy * dy + dz * dz
    t = np.clip(((x - ax) * dx + (y - ay) * dy + (Z - az) * dz) / L2, 0.0, 1.0)
    return np.sqrt((x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 + (Z - az - t * dz) ** 2) - (ra + (rb - ra) * t)


def ellipsoid(x, y, Z, c, r):
    q = np.sqrt(((x - c[0]) / r[0]) ** 2 + ((y - c[1]) / r[1]) ** 2 + ((Z - c[2]) / r[2]) ** 2); return (q - 1.0) * min(r)


def rot2(y, Z, piv, deg):
    """Turn (y, Z) about piv by deg; positive is the way the head goes back (the face's front rises)."""
    e = np.radians(deg); ry = y - piv[0]; rz = Z - piv[1]
    return piv[0] + ry * np.cos(e) + rz * np.sin(e), piv[1] - ry * np.sin(e) + rz * np.cos(e)


# ------------------------------------------------------------------------------------------------ head, jaw, line of sight
# The Z-Anatomy head is in the neutral position, in which no straight line runs from the teeth to the glottis. The head is
# therefore turned HEAD_EXT degrees about a transverse axis at the atlanto-occipital joint: an ASSUMPTION standing in for
# the head-on-neck extension of the sniffing position plus what the blade adds. Flexing the neck on the chest does not
# enter: the neck is this model's fixed frame, and bending it carries larynx, spine and this whole file together.
HEAD_EXT = 40.0
AO_PIVOT = (8.0, 1550.0 - Z0)             # (y, Z) of that axis: read off the Z-Anatomy atlas, rounded
INC_U = (-90.96, 51.29)                   # Z-Anatomy upper incisors' edge midpoint (y, Z), neutral head (the build checks it)
INC_L = (-87.63, 52.41)                   # lower incisors' edge midpoint, mouth shut
JAW_PIVOT = (-4.0, 68.0)                  # head frame (y, Z) the open jaw is turned about: ASSUMED, below and behind the
                                          # condyle (-8, 101), standing in for the hinge plus the condyle's forward slide
OPEN_MIN, OPEN_MAX = 20.0, 45.0           # mm between the incisor edges at mouth_open 0 and 1 (assumed)
SIGHT_CLEAR = 13.0                        # the line of sight (eye to the middle of the glottis) passes this far below the upper
                                          # incisors' edge: about the least that lets the line to the corniculate tubercles clear the teeth (10.6 mm by the edge alone)
EYE_DIST = 350.0                          # eye to the mouth (assumed: a laryngoscopist's 30 to 40 cm)
GLOTTIS = (-15.5, 0.0)                    # (y, Z) of the middle of the glottis


def jaw_angle(open_mm):
    lo, hi = 0.0, 60.0
    for _ in range(60):
        m = 0.5 * (lo + hi); y, Z = rot2(INC_L[0], INC_L[1], JAW_PIVOT, -m)
        if np.hypot(y - INC_U[0], Z - INC_U[1]) < open_mm: lo = m
        else: hi = m
    return lo


PHI_MIN, PHI_MAX = jaw_angle(OPEN_MIN), jaw_angle(OPEN_MAX)


def to_head(y, Z): return rot2(y, Z, AO_PIVOT, -HEAD_EXT)


def from_head(y, Z): return rot2(y, Z, AO_PIVOT, HEAD_EXT)


def to_jaw(yh, Zh, phi=None): return rot2(yh, Zh, JAW_PIVOT, PHI_MAX if phi is None else phi)


def from_jaw(yj, Zj, phi=None): return rot2(yj, Zj, JAW_PIVOT, -(PHI_MAX if phi is None else phi))


def sight():
    """(y, Z) points and unit vectors of the line of sight, in the modelled pose (mouth open OPEN_MAX)."""
    e = np.radians(HEAD_EXT); U = np.array(from_head(*INC_U)); Lw = np.array(from_head(*from_jaw(*INC_L)))
    down = np.array([-np.sin(e), -np.cos(e)])                     # the face's "down" after the turn
    M = U + SIGHT_CLEAR * down; G = np.array(GLOTTIS); d = (M - G); L = np.linalg.norm(d); d /= L
    return {'upper': U, 'lower': Lw, 'lower_min': np.array(from_head(*from_jaw(*INC_L, PHI_MIN))), 'mouth': M, 'glottis': G, 'out': d, 'eye': M + d * EYE_DIST,
            'down': down, 'alpha': float(np.degrees(np.arctan2(-d[0], d[1]))), 'incisors_to_glottis': float(L)}


S_ = sight()
U_M, L_M = S_['upper'], S_['lower']
T_HAT = (L_M - U_M) / np.linalg.norm(L_M - U_M)                   # mouth-plane axes in the modelled pose: t from the upper
A_HAT = np.array([T_HAT[1], -T_HAT[0]])                           # incisors to the lower ones, a out of the mouth
if A_HAT[0] > 0: A_HAT = -A_HAT


# ------------------------------------------------------------------------------------------------ the pharynx
VALL_Z = 20.0            # the vallecula's floor (assumed: about the level of the body of the hyoid)
TONGUE_SLOPE = 0.82


def y_tongue(Z): return -31.0 - TONGUE_SLOPE * (Z - VALL_Z)       # the tongue base just above the vallecula


TR_DRIFT = 0.225         # the trachea runs backward this many mm per mm down (measured)
ESO_TOP, ESO_END = -13.0, -46.0


def drift(Z): return TR_DRIFT * np.maximum(-16.0 - Z, 0.0)


# back wall y by level; then half-width. Below the cricoid these are the collapsed oesophagus (a transverse slit).
PW = [(-50, 2.0), (-16, 2.0), (-9, 1.8), (0, 1.0), (10, -0.8), (18, -2.6), (25, -3.6), (35, -4.5), (55, -7.0), (75, -8.0), (88, -8.6), (97, -10.5), (104, -14.0)]
PA = [(-50, 7.6), (-16, 8.2), (-12, 9.4), (-6, 11.6), (0, 13.5), (8, 15.0), (16, 16.0), (25, 17.5), (40, 18.5), (75, 19.0), (88, 17.5), (97, 14.5), (104, 9.0)]
# front limit y by level: the oesophageal slit, the funnel of the piriform recesses and postcricoid space, the vallecula;
# above it the limit is set far forward and the tongue, drawn separately, is the front wall.
YA = [(-50, 0.3), (-16, 0.3), (-13, -0.3), (-10, -2.2), (-7, -6.5), (-3, -12.5), (1, -17.5), (5, -20.5), (9, -22.0), (16.5, -22.0)]
NASO_TOP = 101.0


def y_ant(Z):
    low = tab(Z, YA, 1)
    return low + (y_tongue(Z) - low) * ss(16.5, 23.5, Z) - 60.0 * ss(27.0, 40.0, Z)


def pw(Z): return tab(Z, PW, 1) + drift(Z)


def pharynx(x, y, Z):
    """Air of the pharynx (negative inside): a rounded section per level from the blind top of the nasopharynx stub down
    through the oro- and hypopharynx, funnelling behind the cricoid into the shut slit of the oesophagus."""
    ya = y_ant(Z) + drift(Z) * (Z < 0); yp = pw(Z); a = tab(Z, PA, 1); yc = 0.5 * (ya + yp); b = np.maximum(0.5 * (yp - ya), 0.3); n = 3.0
    f = ((np.abs(x) / a) ** n + (np.abs(y - yc) / b) ** n) ** (1 / n) - 1.0
    f = f * np.minimum(a, b) * 0.85
    f = smax(f, Z - NASO_TOP, 5.0)
    return smax(f, ESO_END - Z, 1.0)


# ------------------------------------------------------------------------------------------------ the mouth
# Dental arches: (y, half-width at the tooth centres, level of the gum margin), Z-Anatomy tooth by tooth.
ARCH_U = [(-91.5, 0.0, 62.5), (-90.3, 4.6, 62.5), (-87.3, 11.2, 63.0), (-82.5, 17.0, 63.5), (-75.5, 20.2, 63.5), (-69.0, 23.0, 64.0), (-59.5, 24.5, 64.5), (-50.5, 24.5, 66.0), (-43.0, 23.5, 67.5)]
ARCH_L = [(-86.6, 0.0, 44.5), (-85.6, 3.3, 44.5), (-83.3, 8.2, 44.5), (-79.3, 12.9, 45.0), (-72.8, 17.0, 46.0), (-66.0, 20.0, 47.5), (-56.6, 23.3, 50.5), (-46.4, 26.4, 54.0), (-38.0, 28.0, 57.0)]
HP = [(-96, 55.0), (-92.5, 58.5), (-90, 61.0), (-86, 65.5), (-80, 70.5), (-72, 75.0), (-60, 77.5), (-48, 77.5), (-40, 76.5), (-30, 82.0), (-10, 95.0)]       # palate midline height (head frame)
WC = [(-100, 25.0), (-90, 27.0), (-82, 28.5), (-74, 30.0), (-59, 31.5), (-50, 31.0), (-42, 28.0), (-34, 23.5), (-24, 20.0), (0, 19.0)]                # cheek half-width
RIDGE_R = 5.2


def arch_dist(x, y, arch):
    """Distance in the (x, y) plane to an arch (both sides), and the gum-margin level at the nearest point."""
    ax = np.abs(x); best = None; lev = None
    for i in range(len(arch) - 1):
        y0, w0, z0 = arch[i]; y1, w1, z1 = arch[i + 1]; dx, dy = w1 - w0, y1 - y0; L2 = dx * dx + dy * dy
        t = np.clip(((ax - w0) * dx + (y - y0) * dy) / L2, 0.0, 1.0); d = np.hypot(ax - w0 - t * dx, y - y0 - t * dy); z = z0 + t * (z1 - z0)
        if best is None: best, lev = d, z
        else: m = d < best; best = np.where(m, d, best); lev = np.where(m, z, lev)
    return best, lev


def palate_z(x, yh):
    h = tab(yh, HP, 1); wa = np.maximum(np.interp(yh, [r[0] for r in ARCH_U] + [-30.0, -10.0], [r[1] for r in ARCH_U] + [21.0, 19.0]), 4.0)
    drop = np.maximum(h - 64.0, 1.5)
    rug = 0.35 * np.cos(2 * np.pi * (yh + 0.25 * np.abs(x)) / 3.4) * ss(-88.0, -84.0, yh) * ss(-66.0, -72.0, yh) * ss(1.2, 3.5, np.abs(x)) * ss(15.0, 9.0, np.abs(x))   # rugae
    raphe = 0.5 * np.exp(-(x / 1.3) ** 2) * ss(-90.0, -80.0, yh) * ss(-36.0, -44.0, yh)
    return h - drop * np.minimum(np.abs(x) / wa, 1.25) ** 2.3 + rug - raphe


LIP_T = 9.5                                # lip thickness (assumed)
MOUTH_HW, MOUTH_C, MOUTH_HH = 25.5, 18.5, 32.5     # the open mouth's outline in the mouth plane (assumed)


def mouth_plane(y, Z):
    """(t, a): along the line from the upper to the lower incisors, and out of the mouth, from the upper incisors' edge."""
    dy = y - U_M[0]; dz = Z - U_M[1]; return dy * T_HAT[0] + dz * T_HAT[1], dy * A_HAT[0] + dz * A_HAT[1]


def lip_inner(x): return 3.2 - 0.021 * np.minimum(np.abs(x), 30.0) ** 2


def oral(x, y, Z):
    """Air of the mouth proper (negative inside): under the palate, between the cheeks, behind the lips, above the floor."""
    yh, Zh = to_head(y, Z); yj, Zj = to_jaw(yh, Zh); t, a = mouth_plane(y, Z)
    fp = (Zh - palate_z(x, yh)) * 0.9
    fc = np.abs(x) - tab(yh, WC, 1)
    ff = (37.0 + 9.0 * ss(-60.0, -38.0, yj)) - Zj                 # the floor of the mouth (jaw frame); the tongue stands on it
    fl = a - lip_inner(x)
    fb = np.maximum(y - pw(Z) + 1.0, 42.0 - Z)                    # not through the spine, not down into the hypopharynx
    f = smax(smax(fp, fc, 5.0), smax(ff, fl, 4.0), 5.0)
    return smax(f, fb, 3.0)


FACE_R = 50.0                               # the patch of face round the mouth: a rounded boss this wide (longer toward the chin)


def face_back(t): return -47.0 + 0.0 * t                         # where the boss is cut off behind the teeth


def lip_t(t): return 6.0 + (LIP_T - 6.0) * ss(-5.0, 25.0, t)    # the upper lip is drawn thin and drawn back, as a hand holds it


def face_rho(x, t): return np.hypot(x, (t - MOUTH_C) * np.where(t > MOUTH_C, 0.45, 0.9))


def face_out(x, y, Z):
    """Air outside the face (negative inside). The face is a rounded boss round the mouth, longer toward the chin, whose
    flank runs straight back to where build_larynx.py trims it (face_back), so that its cut edge is seen edge-on or not at
    all from the front. It is a stand-in for the patient's face, not a likeness of one."""
    t, a = mouth_plane(y, Z); rho = face_rho(x, t); fb = face_back(t)
    top = lip_inner(x) + lip_t(t); n = 3.0
    q = ((rho / FACE_R) ** n + (np.maximum(a - fb, 0.0) / np.maximum(top - fb, 4.0)) ** n) ** (1 / n) - 1.0
    return np.maximum(-q * 24.0, (fb - 2.0) - a)


def front(x, y, Z):
    """Air outside the face and in the opening between the lips (negative inside)."""
    t, a = mouth_plane(y, Z); n = 2.6
    ap = ((np.abs(x) / MOUTH_HW) ** n + (np.abs(t - MOUTH_C) / MOUTH_HH) ** n) ** (1 / n) - 1.0
    chan = np.maximum(ap * MOUTH_HW * 0.85, (lip_inner(x) - 5.0) - a)
    return smin(face_out(x, y, Z), chan, 4.5)


def ridges(x, y, Z):
    """The two gum ridges the teeth stand in (solid, negative inside)."""
    yh, Zh = to_head(y, Z); yj, Zj = to_jaw(yh, Zh)
    du, zu = arch_dist(x, yh, ARCH_U); dl, zl = arch_dist(x, yj, ARCH_L)
    up = np.sqrt(du ** 2 + np.maximum(zu + RIDGE_R - Zh, 0.0) ** 2) - RIDGE_R
    lo = np.sqrt(dl ** 2 + np.maximum(Zj - (zl - RIDGE_R), 0.0) ** 2) - RIDGE_R
    up = np.maximum(up, Zh - (zu + 13.0)); lo = np.maximum(lo, (zl - 13.0) - Zj)       # only the ridges, not the bone they stand on
    return np.minimum(up, lo), up, lo


# ---- soft palate, uvula, pillars, tonsils (head frame for the palate; the pillars are placed in the modelled pose)
SP = [(-44.0, 75.2), (-32.0, 75.0), (-23.5, 73.6), (-19.0, 71.2)]           # the velum's mid line (head frame y, Z), Z-Anatomy's soft palate
UVULA = ((-17.6, 72.6), (-15.6, 66.6))                                       # uvula base and tip (head frame), Z-Anatomy's


def soft_palate(x, y, Z):
    yh, Zh = to_head(y, Z); ax = np.abs(x); d = None
    ext = 9.5 * ss(5.0, 17.0, ax)                                 # the free edge hangs lower at the sides, where the pillars leave it
    pts = SP + [(SP[-1][0] + 0.30 * 1.0, SP[-1][1] - 1.0)]
    for i in range(len(SP) - 1):
        (y0, z0), (y1, z1) = SP[i], SP[i + 1]; dy, dz = y1 - y0, z1 - z0; t = np.clip(((yh - y0) * dy + (Zh - z0) * dz) / (dy * dy + dz * dz), 0.0, 1.0)
        c = np.hypot(yh - y0 - t * dy, Zh - z0 - t * dz) - (4.3 - 1.4 * (i + t) / 3.0)
        d = c if d is None else np.minimum(d, c)
    y0, z0 = SP[-1]; y1 = y0 + 0.30 * ext; z1 = z0 - 0.95 * ext; dy, dz = y1 - y0 + 1e-6, z1 - z0 - 1e-6
    t = np.clip(((yh - y0) * dy + (Zh - z0) * dz) / (dy * dy + dz * dz), 0.0, 1.0); c = np.hypot(yh - y0 - t * dy, Zh - z0 - t * dz) - (2.9 - 0.7 * t)
    d = np.minimum(d, c)
    uy0, uz0 = from_head(*UVULA[0]); uy1, uz1 = from_head(*UVULA[1])
    uv = cone(x, y, Z, (0.0, uy0, uz0), (0.0, uy1, uz1), 3.3, 2.7)
    d = smax(d, ax - 25.0, 4.0)                                   # it ends in the side walls of the throat
    return smin(d, uv, 2.5)


def head_pt(p): y, Z = from_head(p[1], p[2]); return (p[0], float(y), float(Z))


# pillar paths (x, y, Z) per side, modelled pose: from the velum down to the side of the tongue (palatoglossal) and down
# the side wall of the pharynx (palatopharyngeal); the tonsil lies between them. Placed by eye against the palate above.
PG = [head_pt((16.5, -33.0, 70.0)), (21.0, -34.0, 86.0), (22.5, -40.0, 72.0), (20.5, -46.0, 60.0)]
PPH = [head_pt((12.0, -20.5, 66.5)), (16.5, -13.0, 74.0), (17.8, -11.5, 60.0), (17.2, -10.0, 44.0)]
TONSIL = ((20.5, -22.5, 76.5), (4.6, 6.0, 9.5))


def pillars(x, y, Z):
    def one(x, y, Z, s):
        d = None
        for path, r0, r1 in ((PG, 3.4, 3.0), (PPH, 3.0, 2.2)):
            for i in range(len(path) - 1):
                a = (s * path[i][0], path[i][1], path[i][2]); b = (s * path[i + 1][0], path[i + 1][1], path[i + 1][2]); u0 = i / (len(path) - 1); u1 = (i + 1) / (len(path) - 1)
                c = cone(x, y, Z, a, b, r0 + (r1 - r0) * u0, r0 + (r1 - r0) * u1); d = c if d is None else smin(d, c, 1.5)
        tn = ellipsoid(x, y, Z, (s * TONSIL[0][0], TONSIL[0][1], TONSIL[0][2]), TONSIL[1])
        return smin(d, tn, 3.0)
    return np.minimum(one(x, y, Z, 1.0), one(x, y, Z, -1.0))


# ------------------------------------------------------------------------------------------------ the tongue
# A height field in polar coordinates about a transverse axis through TONGUE_C (in the tongue's root): the surface is at
# radius R(theta, x), theta running from the tip (0) over the dorsum to the vallecula (180). Every tongue movement is a
# change of R, so a vertex slides along its own radius and lands exactly on the new surface.
TONGUE_C = (-70.0, 38.0)
TONGUE_TIP = (-86.3, 70.6)                # where the tip rests behind the lower incisors (modelled pose)
VALL = (-31.3, VALL_Z + 0.4)
_e0 = np.array([TONGUE_TIP[0] - TONGUE_C[0], TONGUE_TIP[1] - TONGUE_C[1]]); _e0 /= np.linalg.norm(_e0)
_n0 = np.array([-_e0[1], _e0[0]])
if _n0[0] < 0: _n0 = -_n0                 # toward the palate and the back
TH_VALL = float(np.degrees(np.arctan2((VALL[0] - TONGUE_C[0]) * _n0[0] + (VALL[1] - TONGUE_C[1]) * _n0[1], (VALL[0] - TONGUE_C[0]) * _e0[0] + (VALL[1] - TONGUE_C[1]) * _e0[1])))
R_VALL = float(np.hypot(VALL[0] - TONGUE_C[0], VALL[1] - TONGUE_C[1]))
# theta, radius in the midline at rest, half-width
TONGUE_R = [(-120, 20.0, 30.0), (-60, 22.0, 30.0), (-22, 30.0, 16.9), (-8, 34.9, 15.6), (0, 35.1, 15.3), (8, 38.9, 17.1), (16, 42.6, 19.4), (26, 47.1, 21.6), (38, 52.2, 23.4), (50, 55.9, 24.0),
            (62, 57.7, 24.0), (74, 57.7, 23.8), (86, 56.3, 22.9), (98, 53.7, 21.7), (110, 47.4, 20.4), (122, 41.4, 20.0), (134, 41.1, 20.0), (TH_VALL, R_VALL, 20.0), (TH_VALL + 8, R_VALL + 3.0, 20.0)]
TK = TH_VALL / 178.6                      # the angles below were first set with the vallecula at 178.6 degrees; they scale with it
TONGUE_FLOOR = 15.0                       # radius of the gutter beside the tongue
BLADE = {}                                # 'mac' / 'miller': (theta grid, x grid, radius the blade allows), set by the build


def tongue_polar(y, Z):
    dy = y - TONGUE_C[0]; dz = Z - TONGUE_C[1]; r = np.hypot(dy, dz)
    th = np.degrees(np.arctan2(dy * _n0[0] + dz * _n0[1], dy * _e0[0] + dz * _e0[1]))
    return r, np.where(th < -120.0, th + 360.0, th)


def _rtab(th, col):
    xs = [r[0] for r in TONGUE_R]; vs = [r[col] for r in TONGUE_R]; d = 4.0
    return 0.25 * np.interp(th - d, xs, vs) + 0.5 * np.interp(th, xs, vs) + 0.25 * np.interp(th + d, xs, vs)


def _dome(u, p=2.5): return (1.0 - np.clip(u, 0.0, 1.0) ** p) ** (1.0 / p)


def _sulcus(th, x):
    """The median groove of the dorsum and, far back, the hint of the foramen caecum."""
    return 0.9 * np.exp(-(x / 1.6) ** 2) * ss(4.0, 20.0, th) * ss(128.0 * TK, 108.0 * TK, th)


def tongue_rest(th, x):
    Rm = _rtab(th, 1); w = _rtab(th, 2); base = ss(118.0 * TK, 150.0 * TK, th)            # far back the tongue fills the pharynx side to side
    g = _dome(np.abs(x) / w, 2.6) * (1 - base) + _dome(np.abs(x) / 30.0, 4.0) * base
    fl = TONGUE_FLOOR + (Rm - TONGUE_FLOOR) * base
    return np.maximum(Rm * g - _sulcus(th, x), fl)


def _blade_r(kind, th, x):
    """Radius the seated blade leaves the tongue (bilinear in the build's table); far outside the table, no limit."""
    tg, xg, R = BLADE[kind]; ti = np.clip((th - tg[0]) / (tg[1] - tg[0]), 0, len(tg) - 1.001); xi = np.clip((x - xg[0]) / (xg[1] - xg[0]), 0, len(xg) - 1.001)
    i = ti.astype(int); j = xi.astype(int); u = ti - i; v = xi - j
    return R[i, j] * (1 - u) * (1 - v) + R[i + 1, j] * u * (1 - v) + R[i, j + 1] * (1 - u) * v + R[i + 1, j + 1] * u * v


SIGHT_TH = float(np.degrees(np.arctan2(S_['out'][0] * _n0[0] + S_['out'][1] * _n0[1], S_['out'][0] * _e0[0] + S_['out'][1] * _e0[1])))
_g = np.array(GLOTTIS) - np.array(TONGUE_C); SIGHT_D = float(abs(_g[0] * S_['out'][1] - _g[1] * S_['out'][0]))       # distance of the line of sight from the tongue's axis


def tongue_pressed(th, x, kind):
    """The tongue under a seated blade: 'miller' (tongue_compress alone: pressed in the midline, bulging both sides) or
    'mac' (tongue_compress with tongue_left: pressed flat, swept to the patient's left of the flange, low on the right)."""
    Rr = tongue_rest(th, x)
    if kind in BLADE: Rb = _blade_r(kind, th, x)
    else:                                                          # no blade table: a flat plate 5.5 mm in front of the line of sight
        Rb = (SIGHT_D - 5.5) / np.maximum(np.cos(np.radians(th - SIGHT_TH - 90.0)), 0.05) + 0.02 * np.maximum(np.abs(x) - 9.0, 0.0) ** 2 + np.maximum(np.abs(x) - 9.0, 0.0) * 0.9
    keep = ss(112.0 * TK, 172.0 * TK, th)                                    # the vallecula end is the lift's to move
    Rc = np.minimum(Rr, Rb); Rc = np.maximum(Rc, np.minimum(Rr, TONGUE_FLOOR - 1.0))
    if kind == 'mac':                                              # the displaced tongue heaps up on the patient's left
        heap = 3.5 * np.exp(-((x - 17.0) / 6.0) ** 2) * ss(15.0, 40.0, th) * ss(150.0 * TK, 120.0 * TK, th)
        Rc = Rc + heap * (Rb > Rr - 0.5)
    return Rc * (1 - keep) + Rr * keep


def tongue(x, y, Z):
    """The tongue as a solid (negative inside)."""
    r, th = tongue_polar(y, Z); R = tongue_rest(th, x)
    f = smax((r - R) * 0.8, np.abs(x) - 31.0, 3.0)
    lim = ss(TH_VALL + 2.0, TH_VALL + 9.0, th) * ss(22.0, 30.0, r)              # beyond the vallecula it is not the tongue's
    return f + 40.0 * lim


# ------------------------------------------------------------------------------------------------ the epiglottis
LEAF_HW = [(3, 0.6), (5, 1.0), (7, 2.0), (10, 4.2), (13, 6.2), (16, 7.4), (19, 8.1), (22, 8.3), (25, 8.3), (28, 8.0), (31, 7.4),
           (33.5, 6.1), (35, 4.2), (36.4, 1.4)]             # half-width by level: Z-Anatomy's leaf plus 0.5 mm of lining
LEAF_TOP = 36.4


def leaf_y(x, Z):
    """The leaf's mid-surface. Read off the cartilage: it leans back 0.19 mm per mm and its sides curl backward. Drawn in
    (assumed): the curl deepened toward an omega in the upper half, the free edge turned a little forward toward the tongue,
    and the bulge of the tubercle low on the laryngeal face."""
    curl = 3.3 + 1.6 * ss(14.0, 28.0, Z)
    return -26.4 + 0.19 * (Z - 7.0) + curl * np.minimum((x / 7.8) ** 2, 1.7) - 2.2 * ss(29.0, 37.0, Z) ** 1.5 * (1.0 - 0.5 * np.minimum((x / 7.8) ** 2, 1.0))


TUBERCLE = 1.1           # mm the tubercle stands out of the laryngeal face (assumed)


def leaf_edge(x, Z):
    """Distance (mm, positive inside the leaf's outline) from the free edge, used for the pale rim and the thin edge."""
    return np.minimum(tab(Z, LEAF_HW, 1) - np.abs(x), LEAF_TOP - Z)


def leaf(x, y, Z):
    hw = tab(Z, LEAF_HW, 1); e = np.minimum(hw - np.abs(x), (LEAF_TOP - Z) * 0.8)
    t = (3.3 - 0.9 * ss(8.0, 34.0, Z)) * (0.42 + 0.58 * ss(0.0, 4.5, e))          # thin toward the free edge
    t = t + TUBERCLE * np.exp(-((Z - 11.5) / 4.0) ** 2 - (x / 3.4) ** 2)          # the tubercle
    r = t / 2
    qx = np.abs(x) - (hw - r); qy = np.abs(y - leaf_y(x, Z) - 0.5 * TUBERCLE * np.exp(-((Z - 11.5) / 4.0) ** 2 - (x / 3.4) ** 2)) * 0.93
    d = np.sqrt(np.maximum(qx, 0) ** 2 + qy ** 2) - r
    d = np.maximum(d, Z - LEAF_TOP + 0.4)
    return np.maximum(d, 6.5 - Z)


# ------------------------------------------------------------------------------------------------ the laryngeal inlet
XV = 3.8                 # half the gap between the vocal processes with the folds apart (ASSUMED abduction: wider than the
                         # Z-Anatomy arytenoids' own place, about 2.5 mm, which the lining matches near glottis_open 0.6)
Y_AC, Y_VP, Y_PC = -22.5, -11.0, -8.3          # anterior commissure, vocal process, posterior commissure (y)
AE = [(4.6, -5.2, 8.6), (6.4, -9.3, 11.6), (7.3, -12.7, 14.6), (7.9, -16.0, 19.4), (8.1, -18.6, 24.0), (7.9, -20.0, 28.0)]
CORNICULATE = (4.5, -5.1, 8.9); CUNEIFORM = (7.0, -11.8, 14.2)
MOUND_C, MOUND_R = (5.6, -6.4, 3.6), (4.3, 4.4, 6.6)


def z_rim(y): return 8.5 + (-4.6 - y) * 1.17          # the plane of the inlet: high in front, low behind


def body(x, y, Z):
    """The solid the larynx makes inside the pharynx, below the plane of the inlet and behind the epiglottis; lower down it
    is the column that holds the trachea and separates it from the oesophagus."""
    a, b, n = 9.3, 13.4, 2.5; yc = -14.7 + drift(Z)
    a = a + 1.6 * ss(-14.0, -24.0, Z)
    f = (((np.abs(x) / a) ** n + (np.abs(y - yc) / b) ** n) ** (1 / n) - 1.0) * a * 0.9
    top = z_rim(y) - 0.4 - 5.2 * ss(-12.5, -8.5, y)             # up to the folds in front (the quadrangular membrane); low behind, where the mounds stand
    f = np.maximum(f, (Z - top) * 0.65)
    frontl = leaf_y(x, Z) - 4.0 * ss(10.0, 5.0, Z)
    return np.maximum(f, frontl - y)


def sides(x, y, Z, fn):
    return np.minimum(fn(x, y, Z, 1.0), fn(x, y, Z, -1.0))


def mounds(x, y, Z):
    """The arytenoid mounds: one soft swelling each side, the corniculate tubercle its low summit, with the bridge of tissue
    between them (the floor of the interarytenoid notch)."""
    def one(x, y, Z, s):
        m = ellipsoid(x, y, Z, (s * MOUND_C[0], MOUND_C[1], MOUND_C[2]), MOUND_R)
        c = np.sqrt((x - s * CORNICULATE[0]) ** 2 + (y - CORNICULATE[1]) ** 2 + (Z - CORNICULATE[2] + 0.9) ** 2) - 2.5
        return smin(m, c, 3.6)
    br = np.minimum(capsule(x, y, Z, (-4.5, -5.6, 2.0), (0.0, -6.0, 0.6), 3.0), capsule(x, y, Z, (4.5, -5.6, 2.0), (0.0, -6.0, 0.6), 3.0))
    return smin(sides(x, y, Z, one), br, 3.2)


def folds(x, y, Z):
    """The aryepiglottic folds: a thick soft roll from each mound to the side of the epiglottis, thinning as it climbs,
    with the cuneiform tubercle a low swelling inside it."""
    def one(x, y, Z, s):
        d = None; n = len(AE) - 1
        for i in range(n):
            a = (s * AE[i][0], AE[i][1], AE[i][2]); b = (s * AE[i + 1][0], AE[i + 1][1], AE[i + 1][2])
            c = cone(x, y, Z, a, b, 2.75 - 1.75 * (i / n) ** 0.8, 2.75 - 1.75 * ((i + 1) / n) ** 0.8)
            d = c if d is None else smin(d, c, 1.0)
        cu = np.sqrt((x - s * CUNEIFORM[0]) ** 2 + (y - CUNEIFORM[1]) ** 2 + (Z - CUNEIFORM[2]) ** 2) - 2.6
        return smin(d, cu, 2.6)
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
CARINA = (-1.0, 11.3, -104.6)             # Z-Anatomy: where its two main bronchi leave the trachea (x, y, Z)
BRONCHUS = {'r': ((-13.8, 17.0, -126.8), 6.6), 'l': ((27.1, 18.4, -139.6), 5.6)}        # Z-Anatomy's next curve point; lumen radius ASSUMED
BRONCHUS_LEN = 26.0
TRACHEA_END = -99.0
LUMEN = [(40.0, -20.1, -8.5, 6.2, 0.40, 0.45, 0.0, XV), (12.0, -25.4, -8.5, 6.2, 0.42, 0.45, 0.0, XV), (8.0, -26.2, -8.5, 6.2, 0.45, 0.50, 0.2, 6.6),
         (6.4, -25.8, -8.5, 5.8, 0.50, 0.55, 0.6, 6.2), (5.0, -25.2, -8.5, 5.2, 0.55, 0.60, 0.75, 5.7), (4.1, -24.7, -8.5, 5.3, 0.55, 0.60, 0.75, 5.8),
         (3.4, -24.2, -8.5, 7.2, 0.52, 0.50, 0.5, 7.4), (1.7, -23.2, -8.5, 7.2, 0.52, 0.50, 0.5, 7.4), (1.0, -22.6, -8.4, XV, 0.50, 0.50, 1.0, XV),
         (-0.3, -22.5, -8.3, XV, 0.50, 0.50, 1.0, XV), (-2.5, -21.6, -8.0, 5.6, 0.52, 0.50, 0.62, XV), (-5.0, -20.2, -7.4, 6.3, 0.50, 0.50, 0.25, XV), (-8.0, -18.9, -6.9, 7.0, 0.50, 0.50, 0.0, XV),
         (-13.0, -17.2, -6.5, 7.6, 0.50, 0.50, 0.0, XV), (-18.0, -16.6, -6.0, 8.4, 0.56, 0.45, 0.0, XV),
         (-130.0, -16.6 + TR_DRIFT * 112, -6.0 + TR_DRIFT * 112, 8.7, 0.58, 0.42, 0.0, XV)][::-1]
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


def bronchus_axis(side):
    c = np.array([CARINA[0], CARINA[1] - 1.5, TRACHEA_END + 6.0]); p = np.array(BRONCHUS[side][0]); d = p - np.array(CARINA); d /= np.linalg.norm(d)
    return c, d


def bronchi(x, y, Z):
    out = None
    for side in ('r', 'l'):
        c, d = bronchus_axis(side); r0 = BRONCHUS[side][1]; b = c + d * (BRONCHUS_LEN + 12.0)
        t = np.clip(((x - c[0]) * d[0] + (y - c[1]) * d[1] + (Z - c[2]) * d[2]) / (BRONCHUS_LEN + 12.0), 0.0, 1.0); s = t * (BRONCHUS_LEN + 12.0)
        rr = r0 + (8.0 - r0) * ss(14.0, 0.0, s) - 0.45 * (0.5 + 0.5 * np.cos(2 * np.pi * s / 3.4)) ** 1.5 * ss(13.0, 17.0, s)
        f = np.sqrt((x - c[0] - s * d[0]) ** 2 + (y - c[1] - s * d[1]) ** 2 + (Z - c[2] - s * d[2]) ** 2) - rr
        out = f if out is None else np.minimum(out, f)
    return out


def lumen(x, y, Z):
    """Air inside the larynx, trachea and the first of both main bronchi (negative inside)."""
    ya, yp, W, tm, e, lam = (ltab(Z, c) for c in range(1, 7))
    rg = ring(Z)
    t = np.clip((y - ya) / (yp - ya), 1e-4, 1 - 1e-4); k = np.log(0.5) / np.log(tm)
    egg = W * np.sin(np.pi * t ** k) ** e
    egg = egg - 0.55 * rg * ss(0.93, 0.72, t)                       # rings in front and at the sides, not on the back wall
    w = egg * (1 - lam) + tri_width(y, ya, ltab(Z, 7)) * lam
    ya = ya + 0.5 * rg
    f = np.maximum(np.maximum(np.abs(x) - w, ya - y), y - yp)
    f = smax(f, TRACHEA_END - Z, 3.0)
    f = smax(f, Z - (z_rim(y) + 5.0), 1.0)                          # the table is the larynx's own: it does not run on up through the tongue
    return smin(f, bronchi(x, y, Z), 1.2)


# ------------------------------------------------------------------------------------------------ everything together
def tissue(x, y, Z):
    air = smin(pharynx(x, y, Z), oral(x, y, Z), 4.0)
    air = smin(air, front(x, y, Z), 4.5)
    t = -air
    t = smin(t, tongue(x, y, Z), 2.2)
    t = smin(t, ridges(x, y, Z)[0], 2.0)
    t = smin(t, soft_palate(x, y, Z), 2.5)
    t = smin(t, pillars(x, y, Z), 3.0)
    t = smin(t, body(x, y, Z), 1.5)
    t = smin(t, mounds(x, y, Z), 2.4)
    t = smax(t, -lumen(x, y, Z), 0.5)
    t = smin(t, leaf(x, y, Z), 1.4)
    t = smin(t, folds(x, y, Z), 2.2)
    t = smin(t, vallecula_folds(x, y, Z), 1.6)
    return t


def larynx_near(x, y, Z):
    """Distance to the movable upper larynx (leaf, folds, the body under them): what the epiglottis takes with it."""
    return np.minimum(np.minimum(leaf(x, y, Z), folds(x, y, Z)), body(x, y, Z))


# ------------------------------------------------------------------------------------------------ the movements
# Each returns displacements (mm) of points given in the MODELLED pose.
HINGE = (-25.5, 5.0)                 # (y, Z) the leaf bends about: its stalk on the thyroid cartilage, just above the folds
LEAN_FALLEN, LEAN_LIFTED = 15.0, -58.0        # degrees from the modelled (Z-Anatomy) pose at epiglottis_lift 0 and 1
LEAN_DOWN = 24.0                     # at epiglottis_down 1: pressed down onto the inlet, its tip curled over the arytenoids
LEAF_STRETCH = 0.04
# How far forward the lift carries the tongue base, by level: what the lifted leaf needs in order to lie against it (the
# leaf's lingual face at LEAN_LIFTED, plus 4 mm), fading out above the lifted tip, where the blade (tongue_compress) holds
# the tongue. At the hyoid's level (Z 17 to 27) it comes to about 16 to 25 mm at full lift: MORE forward travel than this
# file can cite for a hyoid under a blade. It is an ASSUMPTION the full view rests on (the Z-Anatomy hyoid itself is not moved).
def _push_table():
    th = np.linspace(100.0 * TK, TH_VALL, 160); R = tongue_rest(th, np.zeros_like(th)); a = np.radians(th)
    ty = TONGUE_C[0] + R * (np.cos(a) * _e0[0] + np.sin(a) * _n0[0]); tz = TONGUE_C[1] + R * (np.cos(a) * _e0[1] + np.sin(a) * _n0[1]); o = np.argsort(tz)
    lean0 = np.degrees(np.arctan(0.19)); tl = np.tan(np.radians(-(lean0 + LEAN_LIFTED))); ztip = HINGE[1] + 30.0 * np.cos(np.radians(lean0 + LEAN_LIFTED)); rows = []
    for Z in (8.0, 11.0, 14.0, 17.0, 20.0, 23.0, 26.0, 29.0, 33.0, 38.0, 45.0, 55.0, 65.0, 72.0):
        rest = float(max(y_tongue(Z), np.interp(Z, tz[o], ty[o]))) if Z > VALL[1] else float(y_tongue(Z))
        need = rest - (HINGE[0] - tl * (min(Z, ztip) - HINGE[1]) - 2.0) + 4.0 + 2.5 * float(ss(22.0, 28.0, Z))
        rows.append((Z, max(need, 0.0) * float(ss(8.0, 14.0, Z)) * float(1.0 - ss(ztip, 70.0, Z)) ** 1.5))
    return rows


PUSH_DOWN = 0.14                     # and this much downward per mm forward


def lean(t):
    """The leaf's turn (degrees) for the lift parameter t: 0..1 is epiglottis_lift, negative is epiglottis_down (-1 = fully)."""
    t = np.asarray(t, dtype=float)
    return np.where(t >= 0, LEAN_FALLEN + t * (LEAN_LIFTED - LEAN_FALLEN), LEAN_FALLEN - t * (LEAN_DOWN - LEAN_FALLEN))


def bend(x, y, Z, deg, w, curl=0.22):
    """Rotate about the hinge by deg * w * ramp(Z), with the tip curling a little further when it falls back."""
    r = ss(3.0, 9.5, Z) + curl * ss(20.0, 36.0, Z) * (1.0 if deg > 0 else 0.0)        # the turn is complete 4.5 mm above the hinge: the leaf's root goes with it
    a = np.radians(deg) * r * w; s = 1.0 + LEAF_STRETCH * np.minimum(r, 1.0) * w * min(abs(deg) / 40.0, 1.0)
    dy = (y - HINGE[0]) * s; dz = (Z - HINGE[1]) * s
    return HINGE[0] + dy * np.cos(a) + dz * np.sin(a), HINGE[1] - dy * np.sin(a) + dz * np.cos(a)


PUSH = None


def tongue_near(x, y, Z):
    """Roughly the distance (mm) from the tongue's surface or, low down, from the front wall of the vallecula."""
    return np.minimum(np.abs(tongue(x, y, Z)) / 0.8, np.abs(y - y_tongue(Z)) + 60.0 * ss(27.0, 33.0, Z))


def move_epiglottis(x, y, Z, t):
    """Displacement (dy, dZ) from the modelled pose for lift parameter t (see lean). The leaf and what lies close in front
    of it turn about the hinge. What lies behind the leaf (the walls of the vestibule, the aryepiglottic folds) is carried
    by the leaf at its own height, less and less toward the arytenoids, which stay: the folds are drawn out straight rather
    than swung. For t > 0 the tongue base, and with it the vallecula's floor, is carried forward ahead of the leaf."""
    deg = float(lean(t)); w = 1.0 - ss(1.0, FALLOFF, larynx_near(x, y, Z))
    back = leaf_y(x, Z) + 1.5; s = np.maximum(y - back, 0.0)                      # how far behind the leaf
    w = w * (1.0 - ss(1.0, 17.0, s)) ** 1.3
    yq = np.minimum(y, back)
    ny, nz = bend(x, yq, Z, deg, w, 0.22); dy = ny - yq; dz = nz - Z
    if t > 0:
        r_, th_ = tongue_polar(y, Z)
        infront = 1.0 - ss(-1.0, 7.0, y - leaf_y(x, Z))                           # everything in front of the leaf: tongue base, vallecula, the wall beside the leaf's root
        wt = (1.0 - w) * infront * (1.0 - ss(30.0, 36.0, Z) * (1.0 - ss(100.0 * TK, 128.0 * TK, th_))) * (1.0 - ss(11.0, 30.0, leaf_y(x, np.minimum(Z, LEAF_TOP)) - y)); p = tab(Z, PUSH, 1) * t
        dy = dy - p * wt; dz = dz - PUSH_DOWN * p * wt
    return dy, dz


FALLOFF = 11.0                       # mm over which the tissue round the leaf stops following it


def move_glottis_closed(x, y, Z):
    """Displacement dx that brings the folds together: each half swings toward the midline about the anterior commissure,
    the arytenoid mounds travelling with the vocal processes and the notch between them closing to a crease."""
    f = np.clip((y - Y_AC) / (Y_VP - Y_AC), 0.0, 1.0); travel = (XV - 0.12) * f
    back = ss(-13.0, -9.0, y)
    lat = 1.0 - ss(4.0 + 5.5 * back, 9.0 + 4.5 * back, np.abs(x))
    hz_front = ss(-9.0, -3.0, Z) * (1.0 - 0.6 * ss(2.6, 4.4, Z)) * (1.0 - ss(6.5, 9.0, Z))
    hz_back = ss(-9.0, -3.0, Z) * (1.0 - ss(11.0, 20.0, Z))
    h = hz_front * (1 - back) + hz_back * back
    post = 1.0 - ss(-3.6, -2.2, y)                                   # the postcricoid wall and the back wall of the pharynx stay
    return -np.sign(x) * np.minimum(np.abs(x) * 0.9, travel) * lat * h * post


POSTERIOR = (3.0, 3.0)               # (y, Z) the larynx is carried by pressure on the front of the neck (assumed, small)


def move_posterior(x, y, Z):
    yp = pw(Z); u = np.clip((y - yp - 0.4) / (-9.0 - yp), 0.0, 1.0)
    w = ss(0.0, 1.0, u)                                               # the back wall of the pharynx stays; the front moves fully
    near = 1.0 - ss(0.8, 6.0, larynx_near(x, y, Z))
    up = 1.0 - ss(18.0, 34.0, Z) * (1.0 - near)                       # the tongue and oropharynx stay
    down = 1.0 - ss(-16.0, -50.0, Z)                                  # the trachea is held lower down
    w = w * up * down
    return POSTERIOR[0] * w, POSTERIOR[1] * w


def tongue_mask(x, y, Z):
    return (1.0 - ss(1.2, 4.5, np.abs(tongue(x, y, Z)) / 0.8)) * ss(22.0, 26.0, Z)


def move_tongue(x, y, Z, kind):
    """Displacement (dy, dZ) that takes the resting tongue to the shape a seated blade leaves it ('miller' or 'mac')."""
    r, th = tongue_polar(y, Z); dR = (tongue_pressed(th, x, kind) - tongue_rest(th, x)) * tongue_mask(x, y, Z)
    rr = np.maximum(r, 1e-6); return dR * (y - TONGUE_C[0]) / rr, dR * (Z - TONGUE_C[1]) / rr


def jaw_weight(x, y, Z):
    """0..1: how much of the lower jaw's movement a point of the lining takes."""
    yh, Zh = to_head(y, Z); yj, Zj = to_jaw(yh, Zh); t, a = mouth_plane(y, Z)
    du, zu = arch_dist(x, yh, ARCH_U); dl, zl = arch_dist(x, yj, ARCH_L)
    e_up = np.maximum(zu - Zh, 0.0); e_lo = np.maximum(Zj - zl, 0.0)
    w = e_up / np.maximum(e_up + e_lo, 1e-3)                          # 0 at the upper gum, 1 at the lower
    w = w * w * (3 - 2 * w)
    w = w * ss(-22.0, -40.0, yh) * ss(40.0, 54.0, Z)                   # the throat stays
    r, th = tongue_polar(y, Z); wtg = (1.0 - 0.9 * ss(25.0 * TK, 110.0 * TK, th)) * (1.0 - ss(110.0 * TK, 150.0 * TK, th) * 1.0)
    wtg = np.clip(wtg, 0.0, 1.0); m = tongue_mask(x, y, Z)
    w = w * (1 - m) + wtg * m
    lips = ss(lip_inner(x) - 3.0, lip_inner(x) + 1.0, a) * ss(30.0, 45.0, Z)    # lips and face: by height in the mouth plane
    wl = ss(-8.0, 52.0, t)                                          # spread over the whole opening, so the corners of the mouth stretch and do not fold
    return w * (1 - lips) + wl * lips


def move_jaw(x, y, Z, phi):
    """Displacement (dy, dZ) of jaw-borne points when the jaw is at opening angle phi instead of PHI_MAX (full weight)."""
    yh, Zh = to_head(y, Z); yj, Zj = to_jaw(yh, Zh); y2, Z2 = from_head(*from_jaw(yj, Zj, phi)); return y2 - y, Z2 - Z


PUSH = _push_table()


# ------------------------------------------------------------------------------------------------ regions: colour and names
IDS = ['id_other', 'id_epiglottis', 'id_arytenoids', 'id_folds_posterior', 'id_folds_anterior', 'id_trachea', 'id_esophagus_inlet', 'id_tongue', 'id_palate_uvula']


def regions(x, y, Z):
    """Masks 0..1 by point, in the modelled pose."""
    ya = ltab(Z, 1); yh, Zh = to_head(y, Z); t, a = mouth_plane(y, Z)
    d_edge = np.abs(x) - tri_width(y, ya)
    inl = lumen(x, y, Z); inside = 1 - ss(0.0, 2.5, np.abs(inl))
    cord = (1 - ss(-0.6, 3.2, d_edge)) * ss(-3.4, -1.2, Z) * (1 - ss(1.25, 1.75, Z)) * (1 - ss(-10.5, -8.6, y)) * ss(Y_AC - 1.2, Y_AC + 0.6, y)
    vproc = cord * ss(Y_VP - 2.6, Y_VP - 0.6, y)
    lf = 1 - ss(0.2, 1.2, leaf(x, y, Z)); lf = lf * ss(9.0, 14.0, Z)
    rim = lf * (1 - ss(0.0, 2.6, leaf_edge(x, Z))) ** 1.5
    lar_face = lf * ss(-0.4, 0.8, y - leaf_y(x, Z))
    trachea = ss(-12.0, -19.0, Z) * inside
    depth = np.maximum(ss(-14.0, -92.0, Z) * inside, ss(-103.0, -126.0, Z))
    rg = ring(Z) * trachea * ss(0.93, 0.72, np.clip((y - ya) / (tab(Z, LUMEN, 2) - ya), 0, 1)) * ss(TRACHEA_END - 2.0, TRACHEA_END + 3.0, Z)
    vestib = ss(3.6, 4.4, Z) * (1 - ss(7.5, 10.0, Z)) * inside * (1 - ss(-10.5, -8.5, y))
    ventricle = ss(1.4, 2.0, Z) * (1 - ss(3.3, 3.9, Z)) * ss(0.8, 2.2, d_edge) * (1 - ss(-9.5, -8.0, y)) * inside
    ph = 1 - ss(0.0, 2.5, np.abs(pharynx(x, y, Z)))
    eso = ph * ss(-4.0, -12.0, Z)
    postc = ph * (1 - ss(-2.0, 5.0, Z)) * ss(-5.5, -3.0, y - drift(Z)) * (1 - ss(9.0, 12.5, np.abs(x)))
    piri = ph * (1 - ss(-2.0, 7.0, Z)) * ss(8.0, 11.0, np.abs(x)) * ss(-13.0, -9.0, Z)
    vall = (1 - ss(0.0, 3.5, np.abs(y - y_tongue(Z)))) * (1 - ss(22.0, 26.0, Z)) * ss(14.0, 18.0, Z)
    tng = (1.0 - ss(1.2, 4.0, np.abs(tongue(x, y, Z)) / 0.8)) * ss(22.0, 27.0, Z)
    r, th = tongue_polar(y, Z); papil = tng * ss(4.0, 14.0, th) * ss(128.0 * TK, 112.0 * TK, th); tbase = tng * ss(112.0 * TK, 128.0 * TK, th)
    mnd = 1 - ss(0.0, 1.5, np.minimum(mounds(x, y, Z), folds(x, y, Z))); mnd = mnd * ss(3.0, 7.0, Z)
    subgl = ss(-1.0, -4.0, Z) * (1 - ss(-12.0, -18.0, Z)) * inside
    pz = palate_z(x, yh); hard = (1 - ss(0.0, 2.5, np.abs(Zh - pz))) * ss(-41.0, -45.0, yh) * ss(-95.0, -91.0, yh)
    soft = 1 - ss(0.3, 1.8, soft_palate(x, y, Z))
    rd, up, lo = ridges(x, y, Z); gum = 1 - ss(0.2, 1.8, rd)
    fo = face_out(x, y, Z); outside = 1 - ss(0.0, 2.2, np.abs(fo))
    rho = np.hypot(x / MOUTH_HW, (t - MOUTH_C) / MOUTH_HH)
    lipm = ss(lip_inner(x) - 1.0, lip_inner(x) + 2.5, a) * (1 - ss(1.22, 1.42, rho)) * ss(lip_inner(x) + lip_t(t) + 3.0, lip_inner(x) + lip_t(t) - 1.0, a + 4.0 * np.maximum(rho - 1.0, 0.0) * 6.0)
    skin = outside * (1 - lipm)
    recess = np.clip(ventricle + 0.75 * piri + 0.85 * eso + 0.35 * postc + 0.5 * vall, 0, 1)
    pillar = 1 - ss(0.2, 1.6, pillars(x, y, Z))
    return {'cord': cord, 'vproc': vproc, 'leaf': lf, 'rim': rim, 'lar_face': lar_face, 'trachea': trachea, 'depth': depth, 'ring': rg, 'recess': recess, 'tongue': tng, 'papil': papil,
            'tbase': tbase, 'mound': mnd, 'subglottis': subgl, 'vestib': vestib, 'hard': hard, 'soft': soft, 'gum': gum, 'lip': lipm, 'skin': skin, 'eso': eso, 'postc': postc,
            'piri': piri, 'vall': vall, 'pillar': pillar, 'inside': inside, 'ph': ph}


def structure_id(x, y, Z, R=None):
    """Index into IDS for each point (modelled pose): the named structures of the visibility pass."""
    R = R or regions(x, y, Z); n = np.zeros(len(x), dtype=np.int32)
    n[(R['hard'] > 0.5) | (R['soft'] > 0.5)] = 8
    n[R['tongue'] > 0.5] = 7
    n[((R['eso'] > 0.5) | (R['postc'] > 0.5))] = 6
    n[(R['inside'] > 0.5) & (Z < -3.4)] = 5
    n[(leaf(x, y, Z) < 0.9) & (Z > 9.0)] = 1
    ary = ((mounds(x, y, Z) < 0.9) & (Z > 1.9)) | ((folds(x, y, Z) < 0.9) & (Z < 17.5)) | ((R['inside'] > 0.5) & (y > -9.6) & (Z > -3.4) & (Z < 10.0))
    n[ary] = 2
    glot = (R['inside'] > 0.5) & (Z >= -3.4) & (Z < 1.9) & (y <= -9.6) & (np.abs(x) - tri_width(y, ltab(Z, 1)) < 3.4)
    n[glot & (y > 0.5 * (Y_AC + Y_VP))] = 3
    n[glot & (y <= 0.5 * (Y_AC + Y_VP))] = 4
    return n


# ------------------------------------------------------------------------------------------------ meshing
def surface_nets(fn, lo, hi, h, slab=None):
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
                    if k == ax: acc[..., k] += t
                    elif a[k]: acc[..., k] += m
                cnt += m
    act = cnt > 0; idx = -np.ones(act.shape, dtype=np.int64); n = int(act.sum()); idx[act] = np.arange(n)
    ii, jj, kk = np.nonzero(act); p = acc[act] / cnt[act][:, None]
    verts = np.stack([xs[ii] + p[:, 0] * h, ys[jj] + p[:, 1] * h, zs[kk] + p[:, 2] * h], axis=1).astype(np.float64)
    del acc, cnt
    quads = []
    m = S[:-1, 1:-1, 1:-1] != S[1:, 1:-1, 1:-1]; i, j, k = np.nonzero(m); j += 1; k += 1; ins = S[i, j, k]
    q = np.stack([idx[i, j - 1, k - 1], idx[i, j, k - 1], idx[i, j, k], idx[i, j - 1, k]], axis=1); q[~ins] = q[~ins][:, ::-1]; quads.append(q)
    m = S[1:-1, :-1, 1:-1] != S[1:-1, 1:, 1:-1]; i, j, k = np.nonzero(m); i += 1; k += 1; ins = S[i, j, k]
    q = np.stack([idx[i - 1, j, k - 1], idx[i - 1, j, k], idx[i, j, k], idx[i, j, k - 1]], axis=1); q[~ins] = q[~ins][:, ::-1]; quads.append(q)
    m = S[1:-1, 1:-1, :-1] != S[1:-1, 1:-1, 1:]; i, j, k = np.nonzero(m); i += 1; j += 1; ins = S[i, j, k]
    q = np.stack([idx[i - 1, j - 1, k], idx[i, j - 1, k], idx[i, j, k], idx[i - 1, j, k]], axis=1); q[~ins] = q[~ins][:, ::-1]; quads.append(q)
    quads = np.concatenate(quads); quads = quads[(quads >= 0).all(axis=1)]
    a, b, c3 = verts[quads[0, 0]], verts[quads[0, 1]], verts[quads[0, 2]]; nrm = np.cross(b - a, c3 - a); ctr = (a + b + c3) / 3; e = h * 0.5
    g = np.array([fn(np.array([ctr[0] + e]), np.array([ctr[1]]), np.array([ctr[2]]))[0] - fn(np.array([ctr[0] - e]), np.array([ctr[1]]), np.array([ctr[2]]))[0],
                  fn(np.array([ctr[0]]), np.array([ctr[1] + e]), np.array([ctr[2]]))[0] - fn(np.array([ctr[0]]), np.array([ctr[1] - e]), np.array([ctr[2]]))[0],
                  fn(np.array([ctr[0]]), np.array([ctr[1]]), np.array([ctr[2] + e]))[0] - fn(np.array([ctr[0]]), np.array([ctr[1]]), np.array([ctr[2] - e]))[0]])
    if np.dot(nrm, g) < 0: quads = quads[:, ::-1]
    return verts, quads
