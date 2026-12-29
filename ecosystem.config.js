/**
 * Descriptor de procesos PM2 en Modo Clúster para el backend PMS API.
 * - Escala automáticamente a todos los núcleos de CPU disponibles (instances: 'max').
 * - Reinicia workers si superan 350 MB de RAM y concede 5 s de Graceful Shutdown.
 * - Separa archivos de salida estándar y error en el directorio ./logs/.
 */
module.exports = {
  apps: [
    {
      name: 'pms-backend',
      script: './dist/server.js',
      instances: 'max',
      exec_mode: 'cluster',
      autorestart: true,
      watch: false,
      max_memory_restart: '350M',
      kill_timeout: 5000,
      listen_timeout: 8000,
      error_file: './logs/pm2-error.log',
      out_file: './logs/pm2-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss.SSS Z',
      merge_logs: false,
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
        DB_ENGINE: 'in-memory',
        QUEUES_ENABLED: 'false',
        LOG_LEVEL: 'info',
      },
      env_production: {
        NODE_ENV: 'production',
        PORT: 3000,
        DB_ENGINE: 'postgres',
        QUEUES_ENABLED: 'true',
        LOG_LEVEL: 'info',
      },
    },
  ],
};
