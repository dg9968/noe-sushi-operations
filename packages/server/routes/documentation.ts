import express, { Request, Response } from 'express';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const router = express.Router();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Sync documentation files from root to public folder
router.post('/sync', async (req: Request, res: Response) => {
  try {
    // Get to the project root (from packages/server/routes -> ../../..)
    const projectRoot = path.join(__dirname, '..', '..', '..');
    const publicDir = path.join(projectRoot, 'public');

    // Read all .md files from root directory
    const files = await fs.readdir(projectRoot);
    const mdFiles = files.filter(file => file.endsWith('.md'));

    // Copy each .md file to public directory
    let copiedCount = 0;
    for (const file of mdFiles) {
      const sourcePath = path.join(projectRoot, file);
      const destPath = path.join(publicDir, file);

      await fs.copyFile(sourcePath, destPath);
      copiedCount++;
    }

    res.json({
      success: true,
      data: {
        copiedCount,
        files: mdFiles
      },
      message: `Successfully synced ${copiedCount} documentation files`
    });
  } catch (error: any) {
    console.error('Error syncing documentation:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to sync documentation files',
      message: error.message
    });
  }
});

// Get list of all documentation files with categorization
router.get('/list', async (req: Request, res: Response) => {
  try {
    const projectRoot = path.join(__dirname, '..', '..', '..');
    const files = await fs.readdir(projectRoot);
    const mdFiles = files.filter(file =>
      file.endsWith('.md') &&
      file !== 'README.md' // Exclude README
    );

    // Auto-categorize based on filename
    const categorizedFiles = mdFiles.map(filename => {
      let category = 'System'; // Default
      const upperName = filename.toUpperCase();

      if (upperName.includes('INVENTORY') || upperName.includes('UOM') ||
          upperName.includes('UNIT') || upperName.includes('CONTAINS') ||
          upperName.includes('REFERENCE_UNIT')) {
        category = 'Inventory';
      } else if (upperName.includes('AIRTABLE') || upperName.includes('SETUP') ||
                 upperName.includes('FRONTEND') || upperName.includes('CONFIGURATION')) {
        category = 'Setup';
      } else if (upperName.includes('DEPLOYMENT') || upperName.includes('PRODUCTION')) {
        category = 'Deployment';
      }

      // Generate title from filename
      const title = filename
        .replace('.md', '')
        .replace(/_/g, ' ')
        .split(' ')
        .map(word => word.charAt(0) + word.slice(1).toLowerCase())
        .join(' ');

      return {
        name: filename,
        title,
        path: `/${filename}`,
        category
      };
    });

    res.json({
      success: true,
      data: categorizedFiles,
      message: `Found ${categorizedFiles.length} documentation files`
    });
  } catch (error: any) {
    console.error('Error listing documentation:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to list documentation files',
      message: error.message
    });
  }
});

export default router;
