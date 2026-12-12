#!/usr/bin/env bash
# What each Shots job runs: one shot, with the layers the browser needs.
set -e
cd "$(dirname "$0")"
python scene.py -- "${SHOT:-standing}" "${SCALE:-100}" layers
