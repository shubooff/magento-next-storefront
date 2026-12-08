#!/bin/bash
# The second database, used by Magento's integration tests (cli/test).
set -euo pipefail

mariadb -uroot -p"${MARIADB_ROOT_PASSWORD}" <<SQL
CREATE DATABASE IF NOT EXISTS \`${TEST_DB_NAME}\`;
GRANT ALL PRIVILEGES ON \`${TEST_DB_NAME}\`.* TO '${MARIADB_USER}'@'%';
FLUSH PRIVILEGES;
SQL
