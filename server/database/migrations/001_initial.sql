CREATE TABLE IF NOT EXISTS users (
 id INT PRIMARY KEY AUTO_INCREMENT, name VARCHAR(100) NOT NULL,
 email VARCHAR(190) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL,
 role ENUM('admin','cinematographer','editor') NOT NULL,
 is_active BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS auth_sessions (
 id CHAR(36) PRIMARY KEY, user_id INT NOT NULL, expires_at DATETIME NOT NULL,
 FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE, INDEX(expires_at)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS storage_devices (
 id INT PRIMARY KEY AUTO_INCREMENT, name VARCHAR(80) NOT NULL UNIQUE,
 type ENUM('HDD','SSD') NOT NULL, capacity BIGINT UNSIGNED NOT NULL,
 used_space BIGINT UNSIGNED NOT NULL DEFAULT 0,
 status ENUM('active','inactive','maintenance') NOT NULL DEFAULT 'active',
 serial_number VARCHAR(120) NOT NULL DEFAULT '', notes TEXT NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CHECK (used_space <= capacity)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS event_types (
 id INT PRIMARY KEY AUTO_INCREMENT, name VARCHAR(80) NOT NULL UNIQUE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS projects (
 id INT PRIMARY KEY AUTO_INCREMENT, client_name VARCHAR(150) NOT NULL DEFAULT '',
 event_name VARCHAR(200) NOT NULL, event_type_id INT NOT NULL, event_date DATE NULL,
 thumbnail_path VARCHAR(100) NULL, description TEXT NOT NULL, notes TEXT NOT NULL,
 created_by INT NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY(event_type_id) REFERENCES event_types(id), FOREIGN KEY(created_by) REFERENCES users(id),
 INDEX(event_date), INDEX(created_at), INDEX(client_name), INDEX(event_name)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS project_locations (
 id INT PRIMARY KEY AUTO_INCREMENT, project_id INT NOT NULL, storage_device_id INT NOT NULL,
 folder_path VARCHAR(500) NOT NULL, copy_type ENUM('primary','backup') NOT NULL,
 FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
 FOREIGN KEY(storage_device_id) REFERENCES storage_devices(id),
 UNIQUE KEY one_copy_type(project_id,copy_type), UNIQUE KEY different_drives(project_id,storage_device_id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS tags (
 id INT PRIMARY KEY AUTO_INCREMENT, name VARCHAR(80) NOT NULL UNIQUE,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS project_tags (
 project_id INT NOT NULL, tag_id INT NOT NULL, PRIMARY KEY(project_id,tag_id),
 FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
 FOREIGN KEY(tag_id) REFERENCES tags(id)
) ENGINE=InnoDB;
INSERT IGNORE INTO event_types(name) VALUES ('Wedding'),('Engagement'),('Birthday'),('Graduation'),('Concert'),('Ceremony'),('Corporate'),('Documentary'),('Fashion'),('Photography'),('Videography'),('Software'),('Templates'),('Music'),('Graphics'),('Other');
INSERT IGNORE INTO tags(name) VALUES ('Original'),('Edited'),('Photography'),('Video'),('Drone'),('Delivered');
