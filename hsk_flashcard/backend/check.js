const bcrypt = require('bcryptjs');

const hash = '$2a$10$6UJzY0IbebADZfdvcX2uTeBNeaH6pZLrMSJjPTWpsNPx8ueKt7yLK';

bcrypt.compare('admin123', hash).then(result => {
    console.log('Kết quả:', result);
});