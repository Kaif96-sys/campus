import os

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from postgrest import APIError
from supabase import Client, create_client

load_dotenv()

app = Flask(__name__)


@app.after_request
def allow_cross_origin_requests(response):
    """Allow browser clients at any origin to call this public API."""
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    return response


supabase_url = os.getenv("SUPABASE_URL")
supabase_key = os.getenv("SUPABASE_PUBLISHABLE_KEY")
supabase: Client | None = (
    create_client(supabase_url, supabase_key)
    if supabase_url and supabase_key
    else None
)


def get_database():
    if supabase is None:
        return None, (jsonify(error="Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY to connect to the database."), 503)
    return supabase, None


def database_error(error):
    return jsonify(error=getattr(error, "message", str(error))), 500


@app.get("/")
def index():
    return jsonify({
        "service": "events-api",
        "endpoints": [
            "GET /api/events",
            "GET /api/events/<id>",
            "POST /api/registrations",
            "GET /api/me/registrations?user_id=<id>",
            "GET /api/events/<id>/registrations",
        ],
    })


@app.get("/api/events")
def list_events():
    db, error = get_database()
    if error:
        return error
    try:
        result = db.table("events").select("*").execute()
        return jsonify(result.data)
    except APIError as exc:
        return database_error(exc)


@app.get("/api/events/<event_id>")
def get_event(event_id):
    db, error = get_database()
    if error:
        return error
    try:
        result = db.table("events").select("*").eq("id", event_id).limit(1).execute()
        if not result.data:
            return jsonify(error="Event not found"), 404
        return jsonify(result.data[0])
    except APIError as exc:
        return database_error(exc)


@app.post("/api/registrations")
def create_registration():
    db, error = get_database()
    if error:
        return error

    payload = request.get_json(silent=True) or {}
    user_id = payload.get("user_id")
    event_id = payload.get("event_id")
    if not user_id or not event_id:
        return jsonify(error="Both user_id and event_id are required."), 400

    try:
        event_result = (db.table("events").select("id, capacity, status")
                        .eq("id", event_id).limit(1).execute())
        if not event_result.data:
            return jsonify(error="Event not found"), 404
        event = event_result.data[0]

        existing = (db.table("registrations").select("id")
                    .eq("user_id", user_id).eq("event_id", event_id)
                    .limit(1).execute())
        if existing.data:
            return jsonify(error="User is already registered for this event."), 409

        registrations = (db.table("registrations").select("id")
                         .eq("event_id", event_id).execute())
        capacity = event.get("capacity")
        if capacity is not None and len(registrations.data) >= capacity:
            return jsonify(error="Event is full."), 409

        created = db.table("registrations").insert({
            "user_id": user_id,
            "event_id": event_id,
        }).execute()
        data = created.data[0] if created.data else {
            "user_id": user_id,
            "event_id": event_id,
        }
        return jsonify(data), 201
    except APIError as exc:
        return database_error(exc)


@app.get("/api/me/registrations")
def my_registrations():
    # With authentication disabled, the API cannot identify a current user.
    # The caller supplies a user_id; it is not verified as belonging to them.
    user_id = request.args.get("user_id")
    if not user_id:
        return jsonify(error="Provide user_id as a query parameter."), 400

    db, error = get_database()
    if error:
        return error
    try:
        result = (db.table("registrations").select("*, events(*)")
                  .eq("user_id", user_id).execute())
        return jsonify(result.data)
    except APIError as exc:
        return database_error(exc)


@app.get("/api/events/<event_id>/registrations")
def event_registrations(event_id):
    db, error = get_database()
    if error:
        return error
    try:
        event = db.table("events").select("id").eq("id", event_id).limit(1).execute()
        if not event.data:
            return jsonify(error="Event not found"), 404
        result = (db.table("registrations").select("*, users(id, email, role)")
                  .eq("event_id", event_id).execute())
        return jsonify(result.data)
    except APIError as exc:
        return database_error(exc)


if __name__ == "__main__":
    debug = os.getenv("FLASK_DEBUG", "false").lower() == "true"
    app.run(debug=debug)
