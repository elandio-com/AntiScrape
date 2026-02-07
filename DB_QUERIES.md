# Database Queries Reference

Run these queries in the Cloudflare D1 Console.

## Analytics Queries

### Total Links Generated
SELECT COUNT(*) as total_links FROM links;

### Total Unlocks
SELECT COUNT(*) as total_unlocks FROM analytics WHERE event_type = 'unlock';

### Analytics by Type
SELECT 
    event_type, 
    link_type, 
    COUNT(*) as count 
FROM analytics 
GROUP BY event_type, link_type 
ORDER BY event_type, count DESC;

### Recent Activity (Last 100 Events)
SELECT 
    event_type, 
    link_type, 
    created_at 
FROM analytics 
ORDER BY created_at DESC 
LIMIT 100;

### Links Generated Today
SELECT COUNT(*) as today_count 
FROM links 
WHERE DATE(created_at) = DATE('now');

### Links Generated This Month
SELECT COUNT(*) as month_count 
FROM links 
WHERE strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now');

## Link Queries

### Search Link by ID
SELECT * FROM links WHERE id = 'abc12';

### Search Links by Type
SELECT id, type, created_at FROM links WHERE type = 'email';

### Most Recent Links (Last 50)
SELECT id, type, created_at FROM links ORDER BY created_at DESC LIMIT 50;

### Count Links by Type
SELECT type, COUNT(*) as count FROM links GROUP BY type;

### Links Created in Date Range
SELECT id, type, created_at 
FROM links 
WHERE created_at BETWEEN '2025-12-01' AND '2025-12-31' 
ORDER BY created_at DESC;

## Maintenance Queries

### Delete All Links (CAUTION!)
DELETE FROM links;

### Delete All Analytics (CAUTION!)
DELETE FROM analytics;

### Delete Links Older Than 1 Year (if you ever want to clean up)
DELETE FROM links WHERE created_at < datetime('now', '-1 year');

### Delete Specific Link by ID
DELETE FROM links WHERE id = 'abc12';

## Advanced Analytics

### Daily Link Generation Stats (Last 30 Days)
SELECT 
    DATE(created_at) as date, 
    COUNT(*) as links_created 
FROM links 
WHERE created_at >= datetime('now', '-30 days') 
GROUP BY DATE(created_at) 
ORDER BY date DESC;

### Unlock Rate by Type
SELECT 
    l.type,
    COUNT(DISTINCT l.id) as total_links,
    COUNT(a.id) as total_unlocks,
    ROUND(CAST(COUNT(a.id) AS FLOAT) / COUNT(DISTINCT l.id) * 100, 2) as unlock_rate_percent
FROM links l
LEFT JOIN analytics a ON a.link_type = l.type AND a.event_type = 'unlock'
GROUP BY l.type;

### Most Active Days
SELECT 
    DATE(created_at) as date,
    COUNT(*) as activity_count
FROM analytics
GROUP BY DATE(created_at)
ORDER BY activity_count DESC
LIMIT 10;

## Database Schema Reference

### Links Table
- id (TEXT, PRIMARY KEY) - Short ID (e.g., 'abc12')
- encrypted_data (TEXT) - AES-256-GCM encrypted email/phone
- type (TEXT) - 'email', 'phone', 'whatsapp', or 'telegram'
- created_at (DATETIME) - When link was created

### Analytics Table
- id (INTEGER, PRIMARY KEY AUTOINCREMENT)
- event_type (TEXT) - 'generate' or 'unlock'
- link_type (TEXT) - 'email', 'phone', 'whatsapp', or 'telegram'
- created_at (DATETIME) - When event occurred
