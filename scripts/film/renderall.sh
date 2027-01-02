B=/Applications/Blender.app/Contents/MacOS/Blender
cd "$(dirname "$0")"
$B -b --python s1.py -- 100 > log_s1.txt 2>&1
$B -b --python s2.py -- 70 > log_s2.txt 2>&1
$B -b --python world.py -- 400 > log_world.txt 2>&1
echo done
