# Voxa AI - Phase 1

Windows setup (run inside this folder):

    python -m venv venv
    venv\Scripts\activate
    pip install -r requirements.txt
    copy .env.example .env
    python manage.py check
    python manage.py migrate
    python manage.py test
    python manage.py runserver

Then open http://127.0.0.1:8000/
