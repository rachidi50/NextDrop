#!/bin/zsh
# Asks for the YouCan Pay TEST private key and saves it in .env. The key stays invisible.
F="${1:-${0:A:h}/../.env}"
[[ -f "$F" ]] || { echo "No .env file found. Copy .env.example to .env first."; exit 1; }
while true; do
  read -s "K?Paste the private SANDBOX key here (it stays invisible), then press Enter: " || exit 1; echo
  K="${K//[[:space:]]/}"
  [[ "$K" =~ ^pri_sandbox_[A-Za-z0-9_-]{8,100}$ ]] && break
  echo "That is not a test key. It must start with pri_sandbox_ . Try again, or press Ctrl+C."
done
T="$(mktemp "$F.XXXXXX")" && chmod 600 "$T"
grep -vE '^(SUBSCRIPTION_PROVIDER|YOUCANPAY_PRIVATE_KEY)=' "$F" > "$T"
print -r -- "SUBSCRIPTION_PROVIDER=youcanpay
YOUCANPAY_PRIVATE_KEY=$K" >> "$T"
mv "$T" "$F" && grep -qF "YOUCANPAY_PRIVATE_KEY=$K" "$F" && echo "Saved in .env. Subscriptions now use YouCan Pay in test mode." || { echo "NOT saved"; exit 1; }
