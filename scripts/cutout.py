"""Cut product/model photos out of their background for "drop" poster reels.
Usage: python3 scripts/cutout.py src1.jpg dst1.png [src2.jpg dst2.png ...]
Uses rembg (free, runs on CPU). Output is trimmed to the subject with a little padding."""
import sys
from PIL import Image
from rembg import remove, new_session

session = new_session("isnet-general-use")
args = sys.argv[1:]
for src, dst in zip(args[::2], args[1::2]):
    try:
        img = Image.open(src).convert("RGB")
        out = remove(img, session=session, post_process_mask=True)
        # broken cut-outs (complex poses, props) come out in pieces: keep the photo instead
        import numpy as np
        from scipy import ndimage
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
