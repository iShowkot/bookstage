#!/usr/bin/env bash
# What the Shots workflow runs. Edit this to choose what gets rendered.
set -e
cd "$(dirname "$0")"
python survey.py -- grass_bermuda_01 grass_medium_01 grass_medium_02 dandelion_01 celandine_01 periwinkle_plant flower_gazania flower_ursinia flower_heliophila jacaranda_tree moss_01 fern_02 nettle_plant shrub_01
