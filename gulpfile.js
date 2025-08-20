const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const autoprefixer = require('autoprefixer');
const cssnano = require('cssnano') ;
const dartSass = require('sass'); 
const file = require('vinyl-file');
const gulp = require('gulp');
const gulpSass = require('gulp-sass');
const postcss = require('gulp-postcss');
const uglify = require('gulp-uglify');
const rename = require('gulp-rename');
const rimraf = require('rimraf');
const typescript = require('gulp-typescript');
const { sync: glob } = require('glob');

require('dotenv').config();


const outputDir = process.env.OUTPUT || "dist"
const sass = gulpSass(dartSass);

// List of files/folders to PROTECT
const protectedPaths = [
  '.git',
  '.github',
  '.shopifyignore',
  '.gitignore',
  '.gitattributes',
  '.theme-check.yml',
  'README.md',
  'CODE_OF_CONDUCT.md',
  'CONTRIBUTING.md',
  'LICENSE.md',
];
// Paths
const paths = {
  styles: {
    src: 'src/styles/**/*.{css,scss}',
    dest: `${outputDir}/assets`,// 'theme/assets'
  },
  scripts: {
    src: 'src/scripts/**/*.ts', // Now .ts!
    dest: `${outputDir}/assets`,// 'theme/assets'
  },
  assets: {
    src: 'src/**/*.{gif,jpg,png,webp,svg,woff,woff2}',
    dest: `${outputDir}/assets`,// 'theme/assets'
  },
  liquid: {
    src: [
      'src/**/*.{liquid,json,html}',
      '!src/**/*.{gif,jpg,png,webp,svg,woff,woff2}', 
      '!src/styles/**/*.scss', 
      '!src/scripts/**/*.ts'
    ],
    dest: `${outputDir}`,
  }
};

// Clean task: remove all in theme/ except protected
function clearTheme() {
  const baseDir = 'theme/';
  
  // Build glob pattern: match everything except protected
  const pattern = `${baseDir}*`;
  const filesToDelete = glob(pattern, {
    dot: true, // Include dotfiles
    nodir: false // Include directories
  }).filter(file => {
    const basename = file.replace(baseDir, '');
    return !protectedPaths.includes(basename);
  });

  if (filesToDelete.length > 0) {
    filesToDelete.forEach(file => {
      rimraf.sync(file);
    });
    console.log('Cleaned:', filesToDelete.map(f => f.replace(baseDir, '')).join(', '));
  } else {
    console.log('No files to clean.');
  }
}

function assets() {
  return gulp.src(paths.assets.src)
    .pipe(rename(path => {
      path.dirname = '';
    }))
    .pipe(gulp.dest(paths.assets.dest));
}


// CSS: SCSS → Tailwind + Autoprefixer + Minify
function styles() {
  const plugins = [
    require('@tailwindcss/postcss')('tailwind.config.js'),
    autoprefixer(),
  ];
  if(process.env.NODE_ENV === 'production') plugins.push(cssnano())

  return gulp.src(paths.styles.src)
    .pipe(sass().on('error', sass.logError))
    .pipe(postcss(plugins))
    
    // .pipe(rename('theme.css'))
    .pipe(rename(path => {
      path.dirname = '';
    }))
    .pipe(gulp.dest(paths.styles.dest));
}

// TypeScript: .ts → .js + minify
function scripts() {
  const tsProject = typescript.createProject('tsconfig.json');

  return gulp.src(paths.scripts.src)
    .pipe(tsProject())
    .js // Get the compiled JS stream
    .pipe(uglify())
    .pipe(rename(path => {
      path.dirname = '';
    }))
    .pipe(gulp.dest(paths.scripts.dest));
}

// Copy Liquid, JSON, HTML files
function liquid() {
  return gulp.src(paths.liquid.src)
    .pipe(gulp.dest(paths.liquid.dest));
}

function createToml(done){
  const tomlConfig = JSON.parse(process.env.SHOPIFY_ENV_CONFIG);
  if (!tomlConfig) return

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
    console.log(`Directory '${outputDir}' created.`);
  } else {
    console.log(`Directory '${outputDir}' already exists.`);
  }
  
  let str = ''
  const _valEnv = ["development","staging","production"]
  for (const [environment, config] of Object.entries(tomlConfig)) {
    if (!_valEnv.includes(environment.toLowerCase())) continue
    str += `[environments.${environment.toLowerCase()}]\n`
    for(const [key,value] of Object.entries(config)){
      if(key === 'path') continue;
      str += `${key} = "${value}"\n`
    }
    str += `path = "${outputDir}"\n`

    
  }


  const filePath = path.join(__dirname, 'shopify.theme.toml');
  fs.writeFileSync(filePath, str);
  done()
}


gulp.task('toml', function(cb) {
  createToml(cb)
});
gulp.task('clear', async () => {
  clearTheme();
});
gulp.task('assets', async () => {
    assets();
});
gulp.task('css', styles);
gulp.task('js', scripts);
gulp.task('liquid', liquid);


gulp.task('build', gulp.series('clear', 'toml','assets', 'liquid','css', 'js'));
gulp.task('watch', gulp.series('clear', 'toml','assets', 'liquid','css', 'js', async () => {
  gulp.watch(paths.assets.src,  gulp.series('assets'));
  gulp.watch(paths.liquid.src,  gulp.series('liquid'));
  gulp.watch(paths.styles.src,  gulp.series('css'));
  gulp.watch(paths.scripts.src, gulp.series('js'));
}));


function themePull(done) {
  const env = process.env.NODE_ENV || 'development';

  createToml(() => {
    exec(`shopify theme pull -e ${env}`, (err, stdout, stderr) => {
      if (err) {
        console.error('Error ejecutando shopify theme pull:', err);
        return done(err);
      }
      if (stderr) {
        console.error('stderr:', stderr);
      }
      console.log('stdout:', stdout);
      done();
    });
  });
}

gulp.task('pull', themePull);