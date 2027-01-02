#!/bin/zsh
# Usage: convert.sh <out-dir>  — numbers every shot's PNGs into one WebP sequence.
F=${0:A:h}; OUT=$1; mkdir -p $OUT
i=0
for shot in s1 s2 world; do
  for p in $F/out/$shot/*.png(N); do
    o=$OUT/$(printf %04d $i).webp
    [[ $o -nt $p ]] || cwebp -quiet -q 74 -m 6 -sharp_yuv $p -o $o
    i=$((i+1))
  done
done
echo $i frames
