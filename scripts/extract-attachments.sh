#!/bin/bash
# Extracts base64-encoded images from a Claude Code JSONL transcript
# Usage: extract-attachments.sh <transcript.jsonl>

JSONL="$1"
if [ -z "$JSONL" ] || [ ! -f "$JSONL" ]; then
    exit 0
fi

BASENAME=$(basename "$JSONL" .jsonl)
ATTACHDIR="$(dirname "$JSONL")/attachments"

jq -c 'select(.message.content | type == "array") | .message.content[] | select(.type == "image" and .source.type == "base64") | .source' "$JSONL" 2>/dev/null | {
    count=0
    while IFS= read -r source_json; do
        count=$((count + 1))
        media_type=$(printf '%s' "$source_json" | jq -r '.media_type')

        case "$media_type" in
            image/png)     ext="png" ;;
            image/jpeg)    ext="jpg" ;;
            image/gif)     ext="gif" ;;
            image/webp)    ext="webp" ;;
            image/svg+xml) ext="svg" ;;
            *)             ext="bin" ;;
        esac

        mkdir -p "$ATTACHDIR"
        printf '%s' "$source_json" | jq -r '.data' | base64 -d > "$ATTACHDIR/${BASENAME}-$(printf '%03d' $count).$ext"
    done
}
