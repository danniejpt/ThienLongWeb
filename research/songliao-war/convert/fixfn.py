def fx(n):
    b=bytearray()
    for c in n:
        try:b+=c.encode('cp1252')
        except UnicodeEncodeError:
            if ord(c)<256:b.append(ord(c))
            else:return n
    try:return b.decode('gb18030')
    except UnicodeDecodeError:return n
