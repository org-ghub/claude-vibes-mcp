#!/bin/bash
# Formats a Claude Code JSONL transcript into readable markdown
# Usage: ./format-transcript.sh <transcript.jsonl> [output.md]

INPUT="$1"
OUTPUT="${2:-${INPUT%.jsonl}.md}"

if [ -z "$INPUT" ]; then
    echo "Usage: $0 <transcript.jsonl> [output.md]"
    exit 1
fi

if [ ! -f "$INPUT" ]; then
    echo "File not found: $INPUT"
    exit 1
fi

{
    echo "# Claude Code Conversation"
    echo ""
    echo "**Session exported:** $(date)"
    echo ""
    echo "---"
    echo ""

    cat "$INPUT" | while read -r line; do
        type=$(echo "$line" | jq -r '.type // empty')

        if [ "$type" = "file-history-snapshot" ]; then
            continue
        fi

        role=$(echo "$line" | jq -r '.message.role // empty')

        if [ "$role" = "user" ]; then
            content=$(echo "$line" | jq -r '.message.content // empty')

            if echo "$content" | grep -q "^<local-command-caveat>\|^<command-name>"; then
                continue
            fi

            echo "## User"
            echo ""
            echo "$content"
            echo ""
            echo "---"
            echo ""
        elif [ "$role" = "assistant" ]; then
            content=$(echo "$line" | jq -r '.message.content[]? | select(.type == "text") | .text // empty')

            if [ -n "$content" ]; then
                echo "## Assistant"
                echo ""
                echo "$content"
                echo ""
                echo "---"
                echo ""
            fi
        fi
    done
} > "$OUTPUT"

echo "Formatted transcript saved to: $OUTPUT"
