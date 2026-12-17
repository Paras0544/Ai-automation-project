"""Cut product/model photos out of their background for "drop" poster reels.
Usage: python3 scripts/cutout.py [--garment=lower] src1.jpg dst1.png [src2.jpg dst2.png ...]
A "--garment=lower" token applies to the next src/dst pair only: the cut-out then keeps just the trousers/jeans
and drops the model's shirt and shoes (QC failed versus reels for this on 4 and 10 Dec 2026).
Uses rembg (free, runs on CPU). Output is trimmed to the subject with a little padding."""
import sys
import numpy as np
from PIL import Image, ImageFilter
from rembg import remove, new_session
from scipy import ndimage

session = new_session("isnet-general-use")
_cloth = None


def flat_waist(m):
    """The cloth mask's top edge is ragged where the shirt meets the waistband (11 Dec 2026: a triangular spike and
    a jagged notch above grey trousers, QC 3/10). Start the garment at the first row that spans ~the full trouser
    width, so the cut-out gets a clean straight waistband."""
    rows = np.where(m.any(1))[0]
    if len(rows) < 10:
        return m
    top, bot = rows.min(), rows.max()
    band = m[top + (bot - top) // 8: top + (bot - top) // 4]  # hip area: full width, legs not yet split
    cols = np.where(band.any(0))[0]
    if len(cols) < 10:
        return m
    l, r = cols.min(), cols.max()
    for y in range(top, top + (bot - top) // 4):
        if m[y, l:r + 1].mean() >= 0.9:
            if y > top:
                m = m.copy()
                m[:y] = False
            break
    return m


def drop_specks(out):
    """Erase small detached bits (stray dark specks next to the garment, 11 Dec 2026 QC fail) that the
    'separate pieces' check lets through because they're under 2% of the main piece."""
    a = np.array(out.getchannel("A"))
    labels, n = ndimage.label(a > 24)
    if n <= 1:
        return out
    sizes = ndimage.sum(a > 24, labels, range(1, n + 1))
    big = sizes.max()
    small = np.isin(labels, [i + 1 for i, s in enumerate(sizes) if s < 0.02 * big])
    if not small.any():
        return out
    a = a.copy()
    a[small] = 0
    out = out.copy()
    out.putalpha(Image.fromarray(a))
    return out


def cloth():
    global _cloth
    if _cloth is None:
        _cloth = new_session("u2net_cloth_seg")
    return _cloth


def missed_top(img, out):
    """True when the cut-out dropped the top the photo is selling. Close-ups where a dark knit fills the frame
    (12 Dec 2026: vicente-bk, the sweater drop failed QC 2/10 showing 'only a cropped floating head') make the
    background remover keep just the face. Tested on 119 catalogue photos: only vicente-bk has a big top
    (20% of the frame) that the cut-out covers <50% of; every other top is >=50% covered (most >90%)."""
    g = np.array(cloth().predict(img, cc="upper")[0]) > 128
    if g.mean() < 0.15:  # trousers, shoes, small shirts in full-body shots: nothing to judge
        return False
    sub = np.array(out.getchannel("A")) > 128
    return (g & sub).sum() < 0.5 * g.sum()


def garment_only(img, out, cc):
    """Multiply the cut-out's alpha by a clothing-segmentation mask for one garment class.
    Returns None (keep the plain cut-out) when the garment mask looks unreliable."""
    g = np.array(cloth().predict(img, cc=cc)[0]) > 128
    labels, n = ndimage.label(g)
    if n == 0:
        return None
    sizes = ndimage.sum(g, labels, range(1, n + 1))
    subject = (np.array(out.getchannel("A")) > 128).sum()
    # flat-lay / product-only photos: the garment is the whole subject already; confused masks come out tiny or in pieces
    if sizes.max() < 0.9 * g.sum() or g.sum() < 0.25 * subject or g.sum() > 0.95 * subject:
        return None
    # where the garment should fill the cut-out (below the waistband, above the hem) it must cover ~all of it;
    # dark trousers under dark tops come back in jagged pieces (tested 10 Dec 2026: 4 of 7 clean, 3 rejected here)
    sub = np.array(out.getchannel("A")) > 128
    rows = np.where(g.any(1))[0]
    a, b = rows.min() + (rows.max() - rows.min()) // 5, rows.max() - (rows.max() - rows.min()) // 10
    if (g[a:b] & sub[a:b]).sum() < 0.94 * max(1, sub[a:b].sum()):
        return None
    m = labels == int(np.argmax(sizes)) + 1
    m = flat_waist(m)
    keep = Image.fromarray((m * 255).astype("uint8"))
    keep = keep.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1.5))
    alpha = (np.array(out.getchannel("A")).astype(np.float32) * np.array(keep).astype(np.float32) / 255).astype("uint8")
    out = out.copy()
    out.putalpha(Image.fromarray(alpha))
    return out


def below_top(img, out):
    """Fallback when the trouser mask is unreliable: keep the plain cut-out only from where the model's top ends.
    14 Dec 2026: arsino-br's garment mask was rejected, so the full model (red shirt included) stood under the
    peach polo in a versus outfit stack ("two models overlapping", QC 3/10). Returns None if the top can't be found."""
    u = np.array(cloth().predict(img, cc="upper")[0]) > 128
    sub = np.array(out.getchannel("A")) > 128
    w = u.sum(1)
    if w.max() == 0 or not sub.any():
        return None
    rows = np.where(w > 0.2 * w.max())[0]
    srows = np.where(sub.any(1))[0]
    cut = rows.max() + 1 + int(0.015 * (srows.max() - srows.min()))  # skip the shirt's soft hem edge
    keep = sub[cut:].sum()
    # the top must end in the upper half of the subject and leave most of the trousers below it
    if cut > srows.min() + 0.6 * (srows.max() - srows.min()) or keep < 0.3 * sub.sum():
        return None
    m = np.zeros_like(sub)
    m[cut:] = sub[cut:]
    m = flat_waist(m)
    a = np.array(out.getchannel("A")).copy()
    a[~ndimage.binary_dilation(m, iterations=2)] = 0
    a[:cut] = 0
    # 16 Dec 2026: wavel-mb's jeans kept the model's hands and white sneakers (jeans drop, QC 6/10 "includes model
    # hands and sneakers"). The trouser mask is too jagged to use as the cut-out, but its box is reliable: drop
    # everything outside it (hands beside the hips, shoes under the hem).
    try:
        g = np.array(cloth().predict(img, cc="lower")[0]) > 128
        if g.mean() > 0.05:
            gl, gr = np.where(g.any(0))[0][[0, -1]]
            gb = np.where(g.any(1))[0][-1]
            pad = int(0.01 * a.shape[1])
            a[gb + 1 + pad:] = 0
            a[:, :max(0, gl - pad)] = 0
            a[:, gr + 1 + pad:] = 0
    except Exception:
        pass
    out = out.copy()
    out.putalpha(Image.fromarray(a))
    return out


args = sys.argv[1:]
jobs, cc = [], None
while args:
    if args[0].startswith("--garment="):
        cc = args.pop(0).split("=", 1)[1]
        continue
    if len(args) < 2:
        break
    jobs.append((args.pop(0), args.pop(0), cc))
    cc = None

for src, dst, cc in jobs:
    try:
        img = Image.open(src).convert("RGB")
        out = remove(img, session=session, post_process_mask=True)
        try:
            if missed_top(img, out):
                print(f"cutout rejected {src}: kept only part of the subject (the top was dropped)")
                continue
        except Exception as e:  # cloth model missing or failed: fall through to the other checks
            print(f"cutout top check skipped {src}: {e}")
        if cc:
            try:
                g = garment_only(img, out, cc)
                if g is None and cc == "lower":
                    g = below_top(img, out)
                    if g is not None:
                        print(f"cutout garment {cc} (below the top) {src}")
                elif g is not None:
                    print(f"cutout garment {cc} {src}")
                if g is not None:
                    out = g
            except Exception as e:  # cloth model missing or failed: the plain cut-out is still usable
                print(f"cutout garment skipped {src}: {e}")
        out = drop_specks(out)
        # broken cut-outs (complex poses, props) come out in pieces: keep the photo instead
        mask = np.array(out.getchannel("A")) > 128
        labels, n = ndimage.label(mask)
        if n > 1:
            sizes = sorted(ndimage.sum(mask, labels, range(1, n + 1)), reverse=True)
            if sizes[1] > 0.02 * sizes[0]:
                print(f"cutout rejected {src}: {n} separate pieces")
                continue
        if mask.mean() < 0.08:
            print(f"cutout rejected {src}: too little left")
            continue
        box = out.getchannel("A").point(lambda a: 255 if a > 24 else 0).getbbox()
        if box:
            pad = 12
            box = (max(0, box[0] - pad), max(0, box[1] - pad), min(out.width, box[2] + pad), min(out.height, box[3] + pad))
            out = out.crop(box)
        out.save(dst)
        print(f"cutout ok {dst}")
    except Exception as e:  # one bad photo shouldn't stop the others
        print(f"cutout failed {src}: {e}")
