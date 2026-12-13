"""Question bank for "Oops! Infinite Loops!" (Java for and while loops), draft 1.

Each location is labelled i = 0 … i = 11 along the ∞ track; its type follows i % 4
(0 Bytes = food, 1 Java = water, 2 Server Room = shelter, 3 Gold = treasure).
Every code snippet is run through real Java by check_loops.py.

Fields: id, slot, level, kind ("text" typed short answer | "choice"), text, code, answer,
choices (multiple choice: the first is correct), explanation.
"""

P = 'System.out.print'


def q(id, slot, level, kind, text, code, answer, explanation, choices=None):
    d = {"id": id, "slot": slot, "level": level, "kind": kind, "text": text, "code": code.strip("\n"), "answer": answer, "explanation": explanation}
    if choices:
        d["choices"] = choices
        assert choices[0] == answer, id
    return d


WHAT = "What does this print?"
BANK = [
    # ---------------- Fundamental: count runs, read the output of a simple loop ----------------
    q("L-01", "loc-0", "fundamental", "text", WHAT, f"""
for (int i = 0; i < 4; i++) {{
    {P}(i + " ");
}}""", "0 1 2 3", "i starts at 0 and the loop runs while i < 4: 0, 1, 2, 3. At 4 the condition is false and it stops."),
    q("L-02", "loc-1", "fundamental", "text", "How many stars does this print? Type the number.", f"""
for (int i = 1; i <= 5; i++) {{
    {P}("*");
}}""", "5", "i takes the values 1, 2, 3, 4, 5 (<= includes 5), so the body runs 5 times: *****."),
    q("L-03", "loc-2", "fundamental", "text", WHAT, f"""
int n = 3;
while (n > 0) {{
    {P}(n + " ");
    n--;
}}""", "3 2 1", "n is 3, 2, 1 while n > 0, printing each before n-- makes it smaller. When n is 0 the loop stops."),
    q("L-04", "loc-3", "fundamental", "choice", "In this loop header, which part decides when the loop stops?", """
for (int i = 0; i < 10; i++)""", "i < 10", "The middle part is the condition. It is checked before every run; when it is false, the loop stops.",
      ["i < 10", "int i = 0", "i++", "for"]),
    q("L-05", "loc-4", "fundamental", "text", WHAT, f"""
for (int i = 2; i <= 10; i += 2) {{
    {P}(i + " ");
}}""", "2 4 6 8 10", "i starts at 2 and goes up by 2 each time (i += 2): 2, 4, 6, 8, 10. 12 is not <= 10."),
    q("L-06", "loc-5", "fundamental", "text", WHAT, f"""
int x = 10;
do {{
    {P}(x + " ");
    x++;
}} while (x < 5);""", "10", "A do-while runs its body first and checks the condition after. It prints 10 once; then 11 < 5 is false."),
    q("L-07", "loc-6", "fundamental", "choice", "Which loop always runs its body at least once?", "", "do-while",
      "A do-while checks its condition after the body, so the body always runs at least once. for and while check first.",
      ["do-while", "while", "for", "None of them"]),
    q("L-08", "loc-7", "fundamental", "text", WHAT, f"""
String word = "LOOP";
for (int i = 0; i < word.length(); i++) {{
    {P}(word.charAt(i) + " ");
}}""", "L O O P", "word.length() is 4, so i is 0, 1, 2, 3 and charAt(i) gives each letter: L, O, O, P."),
    q("L-09", "loc-8", "fundamental", "choice", WHAT, f"""
int count = 0;
while (count < 3) {{
    count++;
}}
{P}(count);""", "3", "count goes 0 → 1 → 2 → 3. Then 3 < 3 is false, the loop stops, and 3 is printed.",
      ["3", "2", "4", "0"]),
    q("L-10", "loc-9", "fundamental", "choice", "What happens when this runs?", f"""
int i = 0;
while (i < 5) {{
    {P}(i);
}}""", "It prints 0 forever", "Nothing changes i inside the loop, so i < 5 stays true: an infinite loop printing 0. It needs i++.",
      ["It prints 0 forever", "It prints 01234", "It prints nothing", "It prints 0 once"]),
    q("L-11", "loc-10", "fundamental", "text", WHAT, f"""
for (int i = 5; i > 0; i--) {{
    {P}(i + " ");
}}""", "5 4 3 2 1", "i counts down from 5 (i--) while i > 0: 5, 4, 3, 2, 1."),
    q("L-12", "loc-11", "fundamental", "text", WHAT, f"""
int[] nums = {{4, 7, 1}};
for (int i = 0; i < nums.length; i++) {{
    {P}(nums[i] + " ");
}}""", "4 7 1", "nums.length is 3, so i is 0, 1, 2 and nums[i] is 4, 7, 1."),

    # ---------------- Medium: sums, steps, < vs <=, the value after the loop, break/continue ----------------
    q("L-13", "loc-0", "medium", "text", WHAT, f"""
int sum = 0;
for (int i = 1; i <= 4; i++) {{
    sum += i;
}}
{P}(sum);""", "10", "sum adds each i: 0 + 1 + 2 + 3 + 4 = 10."),
    q("L-14", "loc-1", "medium", "text", WHAT, f"""
for (int i = 0; i < 10; i += 3) {{
    {P}(i + " ");
}}""", "0 3 6 9", "i goes up by 3: 0, 3, 6, 9. The next value, 12, is not < 10."),
    q("L-15", "loc-2", "medium", "choice", WHAT, f"""
int i = 0;
while (i < 5) {{
    i++;
}}
{P}(i);""", "5", "The loop stops the first time i < 5 is false, which is when i is 5. i is declared before the loop, so it still exists afterwards.",
      ["5", "4", "6", "0"]),
    q("L-16", "loc-3", "medium", "choice", 'Which loop header prints 1 2 3 4 5 with the body below?', f"""
{P}(i + " ");""", "for (int i = 1; i <= 5; i++)",
      "It must start at 1 and include 5, so <= 5. Using < 5 stops at 4 (off by one); starting at 0 prints a 0 first.",
      ["for (int i = 1; i <= 5; i++)", "for (int i = 1; i < 5; i++)", "for (int i = 0; i < 5; i++)", "for (int i = 0; i <= 5; i++)"]),
    q("L-17", "loc-4", "medium", "text", WHAT, f"""
for (int i = 0; i < 10; i++) {{
    if (i == 4) break;
    {P}(i + " ");
}}""", "0 1 2 3", "break leaves the loop immediately. When i is 4 the loop ends before printing, so only 0 1 2 3 are printed."),
    q("L-18", "loc-5", "medium", "text", WHAT, f"""
for (int i = 1; i <= 5; i++) {{
    if (i == 3) continue;
    {P}(i + " ");
}}""", "1 2 4 5", "continue skips the rest of that run and goes to the next i. Only 3 is skipped."),
    q("L-19", "loc-6", "medium", "choice", WHAT, f"""
int product = 1;
for (int i = 1; i <= 4; i++) {{
    product *= i;
}}
{P}(product);""", "24", "product multiplies by each i: 1 × 1 × 2 × 3 × 4 = 24.", ["24", "10", "12", "120"]),
    q("L-20", "loc-7", "medium", "text", WHAT, f"""
int[] a = {{3, 5, 2, 6}};
int total = 0;
for (int i = 0; i < a.length; i++) {{
    total += a[i];
}}
{P}(total);""", "16", "The loop adds every element: 3 + 5 + 2 + 6 = 16."),
    q("L-21", "loc-8", "medium", "choice", WHAT, f"""
int n = 50;
int steps = 0;
while (n > 1) {{
    n = n / 2;
    steps++;
}}
{P}(steps);""", "5", "Integer division: 50 → 25 → 12 → 6 → 3 → 1. That's 5 steps; then 1 > 1 is false.",
      ["5", "6", "4", "25"]),
    q("L-22", "loc-9", "medium", "text", WHAT, f"""
String w = "banana";
int count = 0;
for (int i = 0; i < w.length(); i++) {{
    if (w.charAt(i) == 'a') count++;
}}
{P}(count);""", "3", "The loop checks each letter of banana; 'a' appears at positions 1, 3 and 5: 3 times."),
    q("L-23", "loc-10", "medium", "choice", WHAT, f"""
int x = 1;
do {{
    x = x * 3;
}} while (x < 50);
{P}(x);""", "81", "x becomes 3, 9, 27, 81. After 81 the check 81 < 50 is false, so it stops and prints 81.",
      ["81", "27", "50", "243"]),
    q("L-24", "loc-11", "medium", "text", WHAT, f"""
for (int i = 9; i >= 0; i -= 3) {{
    {P}(i + " ");
}}""", "9 6 3 0", "i goes down by 3: 9, 6, 3, 0. 0 >= 0 is still true, so 0 is printed; −3 stops the loop."),

    # ---------------- Hard: nested loops, if inside loops, find the bug ----------------
    q("L-25", "loc-0", "hard", "choice", "How many stars does this print?", f"""
for (int r = 0; r < 3; r++) {{
    for (int c = 0; c < 4; c++) {{
        {P}("*");
    }}
}}""", "12", "The inner loop prints 4 stars, and the outer loop runs it 3 times: 3 × 4 = 12.", ["12", "7", "16", "9"]),
    q("L-26", "loc-1", "hard", "choice", "Which change stops this infinite loop and prints 0123456789?", f"""
int i = 0;
while (i < 10) {{
    {P}(i);
}}""", "Add i++; inside the loop", "i never changes, so i < 10 is always true. Adding i++ after the print makes i reach 10 and the loop end.",
      ["Add i++; inside the loop", "Change < to <=", "Start i at 1", "Change while to for"]),
    q("L-27", "loc-2", "hard", "text", WHAT, f"""
int count = 0;
for (int i = 1; i <= 20; i++) {{
    if (i % 3 == 0) {{
         count++;
    }}
}}
{P}(count);""", "6", "i % 3 == 0 is true for the multiples of 3 up to 20: 3, 6, 9, 12, 15, 18. That's 6."),
    q("L-28", "loc-3", "hard", "choice", "How many stars does this print?", f"""
for (int r = 1; r <= 4; r++) {{
    for (int c = 1; c <= r; c++) {{
        {P}("*");
    }}
}}""", "10", "The inner loop runs r times: 1 + 2 + 3 + 4 = 10 stars (a triangle).", ["10", "16", "4", "8"]),
    q("L-29", "loc-4", "hard", "text", WHAT, f"""
String w = "java";
String out = "";
for (int i = w.length() - 1; i >= 0; i--) {{
    out += w.charAt(i);
}}
{P}(out);""", "avaj", "i goes from the last index (3) down to 0, adding letters in reverse order: a, v, a, j."),
    q("L-30", "loc-5", "hard", "choice", WHAT, f"""
for (int i = 1; i <= 3; i++) {{
    for (int j = 1; j <= 3; j++) {{
        if (j == 2) break;
        {P}(i + "" + j + " ");
    }}
}}""", "11 21 31", "break only leaves the inner loop. For each i, j = 1 is printed, then j = 2 breaks: 11, 21, 31.",
      ["11 21 31", "11 12 13", "11", "11 21 31 12 22 32"]),
    q("L-31", "loc-6", "hard", "choice", "Which of these loops never stops?", "", "int i = 0; while (i < 5) { if (i > 2) i++; }",
      "i starts at 0 and only grows when i > 2, which is never true, so i stays 0 and i < 5 is always true. The others reach their end.",
      ["int i = 0; while (i < 5) { if (i > 2) i++; }", "for (int i = 0; i < 5; i++) { }", "int i = 10; while (i > 0) { i -= 3; }", "int i = 0; do { i += 2; } while (i < 7);"]),
    q("L-32", "loc-7", "hard", "text", WHAT, f"""
int[] a = {{1, 2, 3, 4, 5, 6}};
int sum = 0;
for (int i = 0; i < a.length; i += 2) {{
    sum += a[i];
}}
{P}(sum);""", "9", "i is 0, 2, 4 (it goes up by 2), so it adds a[0] + a[2] + a[4] = 1 + 3 + 5 = 9."),
    q("L-33", "loc-8", "hard", "text", WHAT, f"""
for (int i = 1; i <= 3; i++) {{
    for (int j = 1; j <= i; j++) {{
        {P}(j);
    }}
    {P}(" ");
}}""", "1 12 123", "Each row prints 1 up to i, then a space: row 1 prints 1, row 2 prints 12, row 3 prints 123."),
    q("L-34", "loc-9", "hard", "text", WHAT, f"""
int sum = 0;
for (int i = 1; i <= 10; i++) {{
    if (i % 2 == 0) continue;
    sum += i;
}}
{P}(sum);""", "25", "continue skips the even numbers, so only the odd ones are added: 1 + 3 + 5 + 7 + 9 = 25."),
    q("L-35", "loc-10", "hard", "choice", WHAT, f"""
int k = 100;
int count = 0;
do {{
    k = k / 3;
    count++;
}} while (k > 0);
{P}(count);""", "5", "Integer division: 100 → 33 → 11 → 3 → 1 → 0. That's 5 runs; then 0 > 0 is false.",
      ["5", "4", "6", "3"]),
    q("L-36", "loc-11", "hard", "text", WHAT, f"""
String s = "loop";
int i = 0;
while (i < s.length()) {{
    if (s.charAt(i) == 'o') {{
        i++;
        continue;
    }}
    {P}(s.charAt(i));
    i++;
}}""", "lp", "The o's are skipped (continue, after moving i on so the loop doesn't get stuck). Only l and p are printed."),

    # ---------------- Backups for Bytes, Java and Server Room ----------------
    q("L-B01", "backup-living", "fundamental", "text", WHAT, f"""
for (int i = 0; i < 3; i++) {{
    {P}("Hi ");
}}""", "Hi Hi Hi", "The loop runs for i = 0, 1, 2: three times."),
    q("L-B02", "backup-living", "fundamental", "choice", "In this loop header, what does i++ do?", """
for (int i = 0; i < 10; i++)""", "Adds 1 to i after each run", "The last part is the update. It runs after each pass of the body; i++ adds 1 to i.",
      ["Adds 1 to i after each run", "Sets i to 0", "Checks whether i < 10", "Prints i"]),
    q("L-B03", "backup-living", "fundamental", "choice", WHAT, f"""
int k = 0;
while (k < 4) {{
    k = k + 2;
}}
{P}(k);""", "4", "k goes 0 → 2 → 4. Then 4 < 4 is false, so the loop stops and 4 is printed.", ["4", "2", "3", "6"]),
    q("L-B04", "backup-living", "medium", "text", WHAT, f"""
int s = 0;
for (int i = 2; i <= 6; i += 2) {{
    s += i;
}}
{P}(s);""", "12", "i is 2, 4, 6, so s = 2 + 4 + 6 = 12."),
    q("L-B05", "backup-living", "medium", "text", WHAT, f"""
for (int i = 0; i < 8; i++) {{
    if (i % 3 != 0) continue;
    {P}(i + " ");
}}""", "0 3 6", "continue skips every i that isn't a multiple of 3, so only 0, 3 and 6 are printed."),
    q("L-B06", "backup-living", "medium", "choice", "How many times does this loop's body run?", f"""
for (int i = 0; i <= 5; i++) {{
    {P}(i);
}}""", "6", "i is 0, 1, 2, 3, 4, 5. With <= the 5 is included, so that's 6 runs.", ["6", "5", "4", "7"]),
    q("L-B07", "backup-living", "hard", "text", WHAT, f"""
int count = 0;
for (int i = 0; i < 4; i++) {{
    for (int j = i; j < 4; j++) {{
        count++;
    }}
}}
{P}(count);""", "10", "The inner loop starts at j = i, so it runs 4, 3, 2, 1 times: 4 + 3 + 2 + 1 = 10."),
    q("L-B08", "backup-living", "hard", "choice", "This loop never stops. Which change makes it stop?", f"""
for (int i = 1; i != 10; i += 2) {{
    {P}(i + " ");
}}""", "Change != 10 to < 10",
      "i is always odd (1, 3, 5, …), so it is never equal to 10. With < 10 the loop stops after 9. Starting at 3 or adding 4 keeps i odd.",
      ["Change != 10 to < 10", "Start i at 3", "Change i += 2 to i += 4", "Change != 10 to != 12"]),
    q("L-B09", "backup-living", "hard", "text", WHAT, f"""
String w = "racecar";
boolean same = true;
for (int i = 0; i < w.length() / 2; i++) {{
    if (w.charAt(i) != w.charAt(w.length() - 1 - i)) {{
        same = false;
    }}
}}
{P}(same);""", "true", "The loop compares the first letter with the last, the second with the second to last, and so on. racecar reads the same both ways."),

    # ---------------- Backups for Gold ----------------
    q("L-B10", "backup-treasure", "fundamental", "text", WHAT, f"""
for (int i = 10; i <= 13; i++) {{
    {P}(i + " ");
}}""", "10 11 12 13", "i starts at 10 and goes up by 1 until 13 (<= includes 13)."),
    q("L-B11", "backup-treasure", "fundamental", "choice", "How many times does this loop's body run?", f"""
for (int i = 0; i < 6; i++) {{
    {P}("#");
}}""", "6", "i is 0, 1, 2, 3, 4, 5: six values, so six runs.", ["6", "5", "7", "0"]),
    q("L-B12", "backup-treasure", "fundamental", "text", WHAT, f"""
do {{
    {P}("Go ");
}} while (false);""", "Go", "A do-while runs its body once before checking. The condition is false, so it runs exactly once."),
    q("L-B13", "backup-treasure", "medium", "text", WHAT, f"""
int[] v = {{2, 9, 4, 7}};
int max = v[0];
for (int i = 1; i < v.length; i++) {{
    if (v[i] > max) max = v[i];
}}
{P}(max);""", "9", "max starts at 2 and is replaced whenever a bigger value appears: 9 is the largest."),
    q("L-B14", "backup-treasure", "medium", "choice", WHAT, f"""
int i = 10;
while (i > 0) {{
    i -= 4;
}}
{P}(i);""", "-2", "i goes 10 → 6 → 2 → −2. Then −2 > 0 is false, so the loop stops and −2 is printed.", ["-2", "2", "0", "-4"]),
    q("L-B15", "backup-treasure", "medium", "text", WHAT, f"""
int n = 0;
while (true) {{
    n += 5;
    if (n > 12) break;
}}
{P}(n);""", "15", "while (true) would loop forever; break ends it. n goes 5, 10, 15, and 15 > 12 breaks."),
    q("L-B16", "backup-treasure", "hard", "text", WHAT, f"""
int total = 0;
for (int r = 1; r <= 3; r++) {{
    for (int c = 1; c <= 2; c++) {{
        total += r * c;
    }}
}}
{P}(total);""", "18", "For each r, it adds r × 1 + r × 2 = 3r. So 3 + 6 + 9 = 18."),
    q("L-B17", "backup-treasure", "hard", "choice", WHAT, f"""
int count = 0;
for (int i = 0; i < 5; i++) {{
    for (int j = 0; j < 5; j++) {{
        if (j == i) break;
        count++;
    }}
}}
{P}(count);""", "10", "For each i the inner loop counts j = 0 … i − 1 before breaking: 0 + 1 + 2 + 3 + 4 = 10.", ["10", "15", "5", "0"]),
    q("L-B18", "backup-treasure", "hard", "text", WHAT, f"""
int[] a = {{8, 6, 4}};
for (int i = a.length - 1; i >= 0; i--) {{
    {P}(a[i] + " ");
}}""", "4 6 8", "i starts at the last index (2) and counts down to 0, so the array prints backwards."),
]


# ---------------- Draft 2: the class used only for and while loops, with if / else (no do-while, break or continue) ----------------
_NEW = {
    "L-06": q("L-06", "loc-5", "fundamental", "choice", WHAT, f"""
int x = 10;
while (x < 5) {{
    {P}(x + " ");
    x++;
}}""", "Nothing", "A while loop checks its condition first. 10 < 5 is already false, so the body never runs and nothing is printed.",
      ["Nothing", "10", "10 11 12 13 14", "It prints 10 forever"]),
    "L-07": q("L-07", "loc-6", "fundamental", "choice", "This while loop prints 1 2 3. Which for loop prints the same?", f"""
int i = 1;
while (i <= 3) {{
    {P}(i + " ");
    i++;
}}""", "for (int i = 1; i <= 3; i++)",
      "The three parts of the for header are the same three steps: start at 1 (int i = 1), keep going while i <= 3, and add 1 each time (i++).",
      ["for (int i = 1; i <= 3; i++)", "for (int i = 1; i < 3; i++)", "for (int i = 0; i <= 3; i++)", "for (int i = 3; i >= 1; i--)"]),
    "L-17": q("L-17", "loc-4", "medium", "text", WHAT, f"""
for (int i = 1; i <= 6; i++) {{
    if (i % 2 == 0) {{
        {P}("E ");
    }} else {{
        {P}(i + " ");
    }}
}}""", "1 E 3 E 5 E", "i % 2 == 0 is true for even numbers, which print E. The odd numbers go to the else and print themselves."),
    "L-18": q("L-18", "loc-5", "medium", "text", WHAT, f"""
for (int i = 1; i <= 5; i++) {{
    if (i != 3) {{
        {P}(i + " ");
    }}
}}""", "1 2 4 5", "i != 3 means \"i is not 3\". Every i prints except 3."),
    "L-23": q("L-23", "loc-10", "medium", "choice", WHAT, f"""
int x = 1;
while (x < 50) {{
    x = x * 3;
}}
{P}(x);""", "81", "x becomes 3, 9, 27, 81. After 81 the check 81 < 50 is false, so it stops and prints 81.",
      ["81", "27", "50", "243"]),
    "L-30": q("L-30", "loc-5", "hard", "choice", WHAT, f"""
for (int i = 1; i <= 3; i++) {{
    for (int j = 1; j <= 3; j++) {{
        if (i == j) {{
            {P}("X");
        }} else {{
            {P}(".");
        }}
    }}
    {P}(" ");
}}""", "X.. .X. ..X", "Each row prints 3 characters: X where j equals the row number i, a dot everywhere else. So the X moves one place right in each row.",
      ["X.. .X. ..X", "X.. X.. X..", "..X .X. X..", "XXX ... ..."]),
    "L-31": q("L-31", "loc-6", "hard", "choice", "Which of these loops never stops?", "",
      "int i = 0;\nwhile (i < 5) {\n     if (i > 2) {\n         i++;\n     }\n}",
      "i starts at 0 and only grows when i > 2, which is never true, so i stays 0 and i < 5 is always true. The others reach their end.",
      ["int i = 0;\nwhile (i < 5) {\n     if (i > 2) {\n         i++;\n     }\n}", "for (int i = 0; i < 5; i++) { }",
       "int i = 10;\nwhile (i > 0) {\n       i -= 3;\n}", "int i = 0;\nwhile (i < 7) {\n       i += 2;\n}"]),
    "L-34": q("L-34", "loc-9", "hard", "text", WHAT, f"""
int sum = 0;
for (int i = 1; i <= 10; i++) {{
    if (i % 2 == 1) {{
        sum += i;
    }}
}}
{P}(sum);""", "25", "i % 2 == 1 is true only for odd numbers, so only they are added: 1 + 3 + 5 + 7 + 9 = 25."),
    "L-35": q("L-35", "loc-10", "hard", "choice", WHAT, f"""
int k = 100;
int count = 0;
while (k > 0) {{
    k = k / 3;
    count++;
}}
{P}(count);""", "5", "Integer division: 100 → 33 → 11 → 3 → 1 → 0. That's 5 runs; then 0 > 0 is false.",
      ["5", "4", "6", "3"]),
    "L-36": q("L-36", "loc-11", "hard", "text", WHAT, f"""
String s = "loop";
int i = 0;
while (i < s.length()) {{
    if (s.charAt(i) != 'o') {{
        {P}(s.charAt(i));
    }}
    i++;
}}""", "lp", "Only letters that are not 'o' are printed. i++ is outside the if, so i moves on every time and the loop ends. Result: l and p."),
    "L-B05": q("L-B05", "backup-living", "medium", "text", WHAT, f"""
for (int i = 0; i < 8; i++) {{
    if (i % 3 == 0) {{
        {P}(i + " ");
    }}
}}""", "0 3 6", "i % 3 == 0 is true only for multiples of 3, so only 0, 3 and 6 are printed."),
    "L-B12": q("L-B12", "backup-treasure", "fundamental", "text", WHAT, f"""
for (int i = 1; i <= 3; i++) {{
    if (i == 2) {{
        {P}("two ");
    }} else {{
        {P}(i + " ");
    }}
}}""", "1 two 3", "When i is 2 the if prints the word two; for 1 and 3 the else prints the number."),
    "L-B15": q("L-B15", "backup-treasure", "medium", "text", WHAT, f"""
int n = 0;
while (n <= 12) {{
    n += 5;
}}
{P}(n);""", "15", "n goes 5, 10, 15. 10 <= 12 is still true, so it adds 5 once more; 15 <= 12 is false, so the loop stops at 15."),
    "L-B17": q("L-B17", "backup-treasure", "hard", "choice", WHAT, f"""
int count = 0;
for (int i = 0; i < 5; i++) {{
    for (int j = 0; j < 5; j++) {{
        if (j < i) {{
            count++;
        }}
    }}
}}
{P}(count);""", "10", "For each i, j < i is true for i values of j: 0 + 1 + 2 + 3 + 4 = 10.", ["10", "15", "5", "0"]),
}
BANK = [_NEW.get(x["id"], x) for x in BANK]
