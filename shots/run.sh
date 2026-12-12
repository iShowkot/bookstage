#!/usr/bin/env bash
# What the Shots workflow runs. Edit this to choose what gets rendered.
set -e
cd "$(dirname "$0")"
SCALE="${SCALE:-60}"
python scene.py -- standing "$SCALE" layers
