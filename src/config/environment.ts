// Environment configuration for the application

// Derive server URL from current page hostname so network tablets work automatically
const hostname = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
const defaultApiBase = `http://${hostname}:5000`;

export const config = {
  // API Configuration
  api: {
    baseURL: import.meta.env.VITE_API_URL || `${defaultApiBase}/api`,
    timeout: 30000, // 30 seconds
  },

  // Odoo Configuration (uses the main API server)
  odoo: {
    baseURL: import.meta.env.VITE_ODOO_URL || defaultApiBase,
    timeout: 30000, // 30 seconds
  },

  // Application mode
  mode: import.meta.env.VITE_MODE || 'development', // 'development' | 'production' | 'demo'

  // Feature flags
  features: {
    enableOdooIntegration: import.meta.env.VITE_ENABLE_ODOO === 'true',
    enableDemoMode: import.meta.env.VITE_ENABLE_DEMO !== 'false', // default true
    enableLogging: import.meta.env.VITE_ENABLE_LOGGING !== 'false', // default true
  },
  
  // Default connection for development
  development: {
    odoo: {
      url: 'http://localhost:8069',
      database: 'demo_database',
      username: 'admin',
      password: 'admin',
    },
  },
};

// Helper functions
export const isDevelopment = () => config.mode === 'development';
export const isProduction = () => config.mode === 'production';
export const isDemoMode = () => config.mode === 'demo' || config.features.enableDemoMode;

export default config;