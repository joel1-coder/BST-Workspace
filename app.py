from flask import Flask, render_template, request, jsonify
import os, threading, webbrowser

app = Flask(__name__)

DEFAULT = ["apple", "banana", "cherry", "mango", "grape"]
basics = DEFAULT.copy()   # list playground (lives in server memory)
todos = []                # to-do list (lives in server memory)

# ---------------- Pages ----------------
@app.route("/")
def index():
    return render_template("index.html")

@app.route("/basics")
def basics_page():
    return render_template("basics.html")

@app.route("/slicing")
def slicing_page():
    return render_template("slicing.html")

@app.route("/todo")
def todo_page():
    return render_template("todo.html")

# ---------------- List basics API ----------------
def parse_index(raw):
    if raw in (None, ""):
        return None
    try:
        return int(raw)
    except (TypeError, ValueError):
        raise ValueError("Index must be a whole number.")

@app.route("/api/basics")
def basics_state():
    return jsonify(list=basics)

@app.route("/api/basics/<op>", methods=["POST"])
def basics_op(op):
    data = request.get_json() or {}
    value = str(data.get("value") or "").strip()
    before = basics.copy()
    idx, code, explain = None, "", ""
    try:
        i = parse_index(data.get("index"))
        if op == "append":
            if not value:
                raise ValueError("Type a value first.")
            if i is not None:
                raise ValueError("append() always adds to the end and does not use an index. Use insert() to add at an index, or clear the index.")
            basics.append(value)
            idx = len(basics) - 1
            code = f'fruits.append("{value}")'
            explain = f'append() adds the item to the END of the list, so "{value}" lands at index {idx}.'
        elif op == "insert":
            if not value:
                raise ValueError("Type a value first.")
            if i is None:
                raise ValueError("Enter an index for insert.")
            pos = i + len(basics) if i < 0 else i
            pos = max(0, min(pos, len(basics)))
            basics.insert(i, value)
            idx = pos
            code = f'fruits.insert({i}, "{value}")'
            explain = f'insert() puts "{value}" at index {pos}. Every item after it shifts one place to the right.'
        elif op == "remove":
            if not value:
                raise ValueError("Type the value to remove.")
            if i is not None:
                raise ValueError("remove() deletes by value, not by index. Use pop() to remove at an index, or clear the index.")
            if value not in basics:
                raise ValueError(f'"{value}" is not in the list.')
            idx = basics.index(value)
            basics.remove(value)
            code = f'fruits.remove("{value}")'
            explain = f'remove() deletes the FIRST item equal to "{value}" (it was at index {idx}). The rest shift left.'
        elif op == "pop":
            if not basics:
                raise ValueError("The list is empty, nothing to pop.")
            pos = len(basics) - 1 if i is None else (i + len(basics) if i < 0 else i)
            if not 0 <= pos < len(basics):
                raise ValueError("Index out of range.")
            removed = basics.pop(pos)
            idx = pos
            code = "fruits.pop()" if i is None else f"fruits.pop({i})"
            explain = f'pop() removes AND returns the item at index {pos} ("{removed}"). With no index it takes the last item.'
        elif op == "sort":
            basics.sort()
            code = "fruits.sort()"
            explain = "sort() arranges the items in alphabetical order, changing the list in place."
        elif op == "reverse":
            basics.reverse()
            code = "fruits.reverse()"
            explain = "reverse() flips the order of the list in place. The last item becomes the first."
        elif op == "reset":
            basics[:] = DEFAULT
            code = 'fruits = ["apple", "banana", "cherry", "mango", "grape"]'
            explain = "The list is back to its starting value."
        else:
            return jsonify(error="Unknown operation."), 404
    except ValueError as e:
        return jsonify(error=str(e)), 400
    return jsonify(list=basics, before=before, after=basics.copy(), idx=idx,
                   op=op, code=code, explain=explain)

# ---------------- Slicing API ----------------
@app.route("/api/slice", methods=["POST"])
def api_slice():
    d = request.get_json() or {}
    items = [x.strip() for x in str(d.get("items", "")).split(",") if x.strip()]
    if not items:
        return jsonify(error="Type some items separated by commas."), 400
    if len(items) > 20:
        return jsonify(error="Use at most 20 items."), 400

    def val(k):
        v = d.get(k)
        return None if v in (None, "") else int(v)
    try:
        start, stop, step = val("start"), val("stop"), val("step")
    except (TypeError, ValueError):
        return jsonify(error="Start, stop and step must be whole numbers."), 400
    if step == 0:
        return jsonify(error="Slice step cannot be zero."), 400

    sl = slice(start, stop, step)
    idxs = list(range(len(items)))[sl]
    result = [items[i] for i in idxs]
    s, e, stp = sl.indices(len(items))
    f = lambda x: "" if x is None else str(x)
    code = f"items[{f(start)}:{f(stop)}" + (f":{step}" if step is not None else "") + "]"
    if not idxs:
        explain = f"Python reads this as start={s}, stop={e}, step={stp}. Nothing lies in that path, so the result is an empty list []."
    else:
        stop_txt = "the beginning of the list" if (stp < 0 and e < 0) else f"index {e}"
        direction = "forward" if stp > 0 else "backward"
        explain = (f"Python reads this as start={s}, stop={e}, step={stp}. It walks {direction} from index {s} "
                   f"in jumps of {abs(stp)} and stops before {stop_txt}. Picked indexes: {idxs}.")
    return jsonify(items=items, indices=idxs, result=result, code=code, explain=explain)

# ---------------- To-do API ----------------
def todo_payload(**extra):
    return jsonify(list=todos, repr=repr(todos), **extra)

@app.route("/api/todo")
def todo_get():
    return todo_payload()

@app.route("/api/todo", methods=["POST"])
def todo_add():
    d = request.get_json() or {}
    task = str(d.get("task", "")).strip()
    if not task:
        return jsonify(error="Type a task first."), 400
    if len(task) > 120 or len(todos) >= 50:
        return jsonify(error="Task too long (max 120 chars) or list full (max 50)."), 400
    date_val = str(d.get("date") or "").strip()
    time_val = str(d.get("time") or "").strip()
    alarm = bool(d.get("alarm", bool(date_val or time_val)))
    item = {
        "task": task,
        "completed": False,
        "date": date_val,
        "time": time_val,
        "alarm": alarm,
    }
    todos.append(item)
    return todo_payload(code=f"todos.append({repr(item)})")

@app.route("/api/todo/<int:i>/toggle", methods=["PATCH"])
def todo_toggle(i):
    if not 0 <= i < len(todos):
        return jsonify(error="No task at that position."), 400
    todos[i]["completed"] = not todos[i]["completed"]
    state = todos[i]["completed"]
    return todo_payload(code=f'todos[{i}]["completed"] = {state}')

@app.route("/api/todo/<int:i>", methods=["PATCH"])
def todo_update(i):
    if not 0 <= i < len(todos):
        return jsonify(error="No task at that position."), 400
    d = request.get_json() or {}
    for k in ("task", "date", "time"):
        if k in d:
            todos[i][k] = str(d[k] or "").strip()
    if "alarm" in d:
        todos[i]["alarm"] = bool(d["alarm"])
    if "completed" in d:
        todos[i]["completed"] = bool(d["completed"])
    return todo_payload(code=f"todos[{i}].update({repr(d)})")

@app.route("/api/todo/<int:i>", methods=["DELETE"])
def todo_remove(i):
    if not 0 <= i < len(todos):
        return jsonify(error="No task at that position."), 400
    todos.pop(i)
    return todo_payload(code=f"todos.pop({i})")

@app.route("/api/todo/clear", methods=["POST"])
def todo_clear():
    todos.clear()
    return todo_payload(code="todos.clear()")

if __name__ == "__main__":
    if not os.environ.get("WERKZEUG_RUN_MAIN"):
        threading.Timer(1.5, lambda: webbrowser.open("http://127.0.0.1:5001")).start()
    app.run(debug=True, port=5001)
