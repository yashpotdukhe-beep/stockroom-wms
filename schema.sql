CREATE TABLE IF NOT EXISTS products (
    sku VARCHAR(40) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    minimum INT NOT NULL CHECK (minimum >= 0)
);

CREATE TABLE IF NOT EXISTS warehouses (
    code VARCHAR(40) PRIMARY KEY,
    name VARCHAR(100) NOT NULL
);

CREATE TABLE IF NOT EXISTS movements (
    id INTEGER PRIMARY KEY AUTO_INCREMENT,
    stamped VARCHAR(30) NOT NULL,
    sku VARCHAR(40) NOT NULL,
    origin VARCHAR(40),
    destination VARCHAR(40),
    qty INT NOT NULL CHECK (qty > 0),
    note VARCHAR(100),
    FOREIGN KEY (sku) REFERENCES products(sku),
    FOREIGN KEY (origin) REFERENCES warehouses(code),
    FOREIGN KEY (destination) REFERENCES warehouses(code),
    CHECK (origin IS NOT NULL OR destination IS NOT NULL),
    CHECK (origin <> destination)
);
