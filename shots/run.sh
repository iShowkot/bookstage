#!/usr/bin/env bash
# What the Shots workflow runs. Edit this to choose what gets rendered.
set -e
cd "$(dirname "$0")"
SCALE="${SCALE:-60}"
for shot in flat standing close; do
  python scene.py -- "$shot" "$SCALE"
done
