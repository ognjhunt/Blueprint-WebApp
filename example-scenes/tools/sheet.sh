#!/bin/sh
# Contact sheet: tools/sheet.sh '<glob>' out.png [cols]
ffmpeg -loglevel error -y -pattern_type glob -i "$1" -filter_complex "tile=${3:-2}x4:padding=4" -frames:v 1 "$2"
