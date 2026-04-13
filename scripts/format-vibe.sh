#!/bin/bash
# Formats all JSONL transcripts for a vibe into a single markdown summary
# Usage: ./format-vibe.sh <vibe-name> [output.md]

VIBE="$1"
VIBE_DIR=~/claude-exports/"$VIBE"
OUTPUT="${2:-$VIBE_DIR/summary.md}"

if [ -z "$VIBE" ]; then
    echo "Usage: $0 <vibe-name> [output.md]"
    echo ""
    echo "Available vibes:"
    ls -d ~/claude-exports/*/ 2>/dev/null | xargs -n1 basename
    exit 1
fi

if [ ! -d "$VIBE_DIR" ]; then
    echo "Vibe directory not found: $VIBE_DIR"
    echo ""
    echo "Available vibes:"
    ls -d ~/claude-exports/*/ 2>/dev/null | xargs -n1 basename
    exit 1
fi

FILES=$(for f in "$VIBE_DIR"/*.jsonl; do ts=$(echo "$f" | grep -oE '[0-9]{8}_[0-9]{6}'); echo "$ts $f"; done | sort | cut -d' ' -f2-)

if [ -z "$FILES" ]; then
    echo "No JSONL files found in $VIBE_DIR"
    exit 1
fi

FILE_COUNT=$(echo "$FILES" | wc -l | tr -d ' ')

ATTACH_COUNT=0
if [ -d "$VIBE_DIR/attachments" ]; then
    ATTACH_COUNT=$(ls "$VIBE_DIR/attachments/" 2>/dev/null | wc -l | tr -d ' ')
fi

{
    echo "# Vibe: $VIBE"
    echo ""
    echo "**Summary generated:** $(date)"
    echo "**Sessions:** $FILE_COUNT"
    if [ "$ATTACH_COUNT" -gt 0 ]; then
        echo "**Attachments:** $ATTACH_COUNT (see attachments/ folder)"
    fi
    echo ""
    echo "---"
    echo ""

    SESSION_NUM=0
    for FILE in $FILES; do
        SESSION_NUM=$((SESSION_NUM + 1))
        FILENAME=$(basename "$FILE")

        TIMESTAMP=$(echo "$FILENAME" | grep -oE '[0-9]{8}_[0-9]{6}' | head -1)
        if [ -n "$TIMESTAMP" ]; then
            FORMATTED_DATE=$(echo "$TIMESTAMP" | sed 's/\([0-9]\{4\}\)\([0-9]\{2\}\)\([0-9]\{2\}\)_\([0-9]\{2\}\)\([0-9]\{2\}\)\([0-9]\{2\}\)/\1-\2-\3 \4:\5:\6/')
        else
            FORMATTED_DATE="Unknown"
        fi

        echo "## Session $SESSION_NUM - $FORMATTED_DATE"
        echo ""
        echo "*File: $FILENAME*"

        SESSION_BASE=$(basename "$FILE" .jsonl)
        SESSION_ATTACHMENTS=$(ls "$VIBE_DIR/attachments/${SESSION_BASE}-"* 2>/dev/null)
        if [ -n "$SESSION_ATTACHMENTS" ]; then
            echo ""
            echo "**Attachments from this session:**"
            echo "$SESSION_ATTACHMENTS" | while read -r att; do
                echo "- $(basename "$att")"
            done
        fi
        echo ""

        jq -r '
            select(.type == "user" or .type == "assistant") |
            .message as $msg |
            .type as $type |
            if $type == "user" then
                (if ($msg.content | type) == "string" then $msg.content
                 elif ($msg.content | type) == "array" then
                    ([.message.content[]? | select(.type == "text") | .text] | join("\n"))
                 else "" end) as $content |
                if ($content | length) == 0 then empty
                elif ($content | test("^<local-command-caveat>|^<command-name>|^<system-reminder>")) then empty
                else "### User\n\n\($content)\n"
                end
            elif $type == "assistant" then
                (if ($msg.content | type) == "array" then
                    [.message.content[]? | select(.type == "text") | .text] | join("\n")
                 elif ($msg.content | type) == "string" then $msg.content
                 else "" end) as $content |
                if ($content | length) > 0 then
                    "### Assistant\n\n\($content)\n"
                else empty end
            else empty end
        ' "$FILE" 2>/dev/null

        echo "---"
        echo ""
    done
} > "$OUTPUT"

echo "Vibe summary saved to: $OUTPUT"
echo "Includes $FILE_COUNT session(s)"
if [ "$ATTACH_COUNT" -gt 0 ]; then
    echo "Includes $ATTACH_COUNT attachment(s) in attachments/"
fi
