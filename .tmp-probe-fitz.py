import pymupdf, json, sys

path = sys.argv[1]
doc = pymupdf.open(path)
print('pages', doc.page_count)
for pno in [0, 1, 2, 5, 10, 15]:
    if pno >= doc.page_count:
        break
    page = doc[pno]
    print('\n--- page', pno + 1, page.rect)
    infos = page.get_image_info(xrefs=True)
    print('images', len(infos))
    for i in infos[:4]:
        print({k: i.get(k) for k in ('xref', 'width', 'height', 'bbox', 'colorspace', 'cs-name', 'bpc', 'xres', 'yres')})
    ds = page.get_drawings()
    print('drawings', len(ds))
    for d in ds[:4]:
        print(' rect', d['rect'], 'fill', d.get('fill'), 'color', d.get('color'), 'w', d.get('width'), 'items', len(d.get('items', [])))
    text = page.get_text('dict')
    caps = []
    labels = 0
    for b in text['blocks']:
        for l in b.get('lines', []):
            s = ''.join(sp['text'] for sp in l['spans']).strip()
            if s:
                labels += 1
                if 'fig' in s.lower():
                    caps.append((s[:80], l['bbox']))
    print('lines', labels, 'fig-lines', caps[:5])
    if infos:
        xref = infos[0]['xref']
        img = doc.extract_image(xref)
        print('extract', {k: img.get(k) for k in ('ext', 'width', 'height', 'colorspace', 'xres', 'yres', 'smask')}, 'bytes', len(img.get('image', b'')))
