Web fonts served from this site

Schibsted Grotesk is served from our own domain in woff2, from the latin and latin-ext subsets of the
@fontsource-variable/schibsted-grotesk 5.3.1 npm package. The latin-ext file is served as the package ships it. The latin
file is split into two subsets by our script, scripts/fonts/subset-schibsted.py: a core file with ASCII and the few other
characters our pages show, and a file with the rest of its characters. The script only leaves characters out: the
outlines, weights, metrics and OpenType features of the characters each file keeps are unchanged, and the name table,
with the copyright notice, is kept. The files are in client/src/assets/fonts/ and are built to /assets/ with a content
hash in the name.

It is licensed under the SIL Open Font License, Version 1.1, with no Reserved Font Name, so the subsets keep the name
Schibsted Grotesk. The licence text that ships with the package is in this folder.
