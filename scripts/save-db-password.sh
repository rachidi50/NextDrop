#!/bin/zsh
# Asks for the Atlas database password, saves it in .env, then tests the connection.
F="${1:-${0:A:h}/../.env}"
while true; do
  read -s "P?Paste ONLY the password here (it stays invisible), then press Enter: "; echo
  P="${P//[[:space:]]/}"
  [[ "$P" =~ ^[A-Za-z0-9]{8,64}$ ]] && break
  echo "That was not a password. Try again."
done
sed -i '' -E "/^MONGODB_URI=/s#(_db_user:)[^@]*@#\1${P}@#" "$F"
if grep -qF "_db_user:${P}@" "$F"; then echo "Saved in .env"; else echo "NOT saved"; exit 1; fi
unset P
[[ -n "$1" ]] || { echo "Testing the connection..."; node "${0:A:h}/test-db.mjs"; }
