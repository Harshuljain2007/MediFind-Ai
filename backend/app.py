from flask import Flask, jsonify
from flask_cors import CORS
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from flask_migrate import Migrate
from config import Config
from models import db
from routes.admin import admin_bp
from routes.ai import ai_bp
from routes.auth import auth_bp
from routes.inventory import inventory_bp
from routes.medicines import medicines_bp
from routes.pharmacies import pharmacies_bp
from seed import seed_database


def create_app():
    app = Flask(__name__)
    app.config.from_object(Config)

    db.init_app(app)
    Migrate(app, db)
    CORS(app, resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}})
    Limiter(get_remote_address, app=app, default_limits=["120 per minute"])

    app.register_blueprint(auth_bp)
    app.register_blueprint(medicines_bp)
    app.register_blueprint(pharmacies_bp)
    app.register_blueprint(inventory_bp)
    app.register_blueprint(admin_bp)
    app.register_blueprint(ai_bp)

    @app.get("/api/health")
    def health():
        return jsonify({"status": "ok", "service": "MediFind AI Flask API"})

    @app.errorhandler(404)
    def not_found(_err):
        return jsonify({"error": "Endpoint not found."}), 404

    @app.errorhandler(500)
    def internal_error(_err):
        return jsonify({"error": "Unexpected server error."}), 500

    with app.app_context():
        db.create_all()
        seed_database()

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
