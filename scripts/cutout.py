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


def garment_only(img, out, cc):
    """Multiply the cut-out's alpha by a clothing-segmentation mask for one garment class.
    Returns None (keep the plain cut-out) when the garment mask looks unreliable."""
    global _cloth
    if _cloth is None:
        _cloth = new_session("u2net_cloth_seg")
    g = np.array(_cloth.predict(img, cc=cc)[0]) > 128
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
    keep = Image.fromarray(((labels == int(np.argmax(sizes)) + 1) * 255).astype("uint8"))
    keep = keep.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1.5))
    alpha = (np.array(out.getchannel("A")).astype(np.float32) * np.array(keep).astype(np.float32) / 255).astype("uint8")
    out = out.copy()
    out.putalpha(Image.fromarray(alpha))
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
        if cc:
            try:
                g = garment_only(img, out, cc)
                if g is not None:
                    out = g
                    print(f"cutout garment {cc} {src}")
            except Exception as e:  # cloth model missing or failed: the plain cut-out is still usable
                print(f"cutout garment skipped {src}: {e}")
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
