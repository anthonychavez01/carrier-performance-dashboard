"""
Manage dashboard accounts from the command line. Owner: data & backend.

The admin panel needs an admin to log in, so the first admin is made here.
Passwords are typed at a hidden prompt - never as an argument, so they stay
out of shell history and the process list.

    python manage_users.py create-admin          first admin (or another)
    python manage_users.py list                  every account
    python manage_users.py set-password EMAIL    new password, no change forced
    python manage_users.py unlock EMAIL          clear a login lockout
"""
import getpass
import sys

from dashboard.auth import passwords, store


def ask(prompt, check=None):
    while True:
        value = input(prompt).strip()
        problem = check(value) if check else None
        if not problem:
            return value
        print(f'  {problem}')


def ask_password(email):
    while True:
        first = getpass.getpass('Password (hidden): ')
        problem = passwords.password_error(first, email)
        if problem:
            print(f'  {problem}')
            continue
        if getpass.getpass('Same again: ') != first:
            print('  The two did not match.')
            continue
        return first


def find(email):
    user = store.find_by_email(passwords.clean_email(email))
    if not user:
        sys.exit(f'No account with the email {email}.')
    return user


def create_admin():
    name = ask('Name: ', passwords.name_error)
    email = passwords.clean_email(ask('Email: ', lambda v: passwords.email_error(passwords.clean_email(v))))
    if store.find_by_email(email):
        sys.exit(f'{email} is already registered. Use set-password, or the admin panel.')
    password = ask_password(email)
    store.create_user(name, email, passwords.hash_password(password), role='admin', must_change=False)
    print(f'Admin {email} created. Log in at /login.')


def list_users():
    users = store.list_users()
    if not users:
        print('No accounts yet. Start with: python manage_users.py create-admin')
    for u in users:
        v = store.admin_view(u)
        flags = [x for x, on in (('inactive', not v['is_active']), ('locked', v['locked']),
                                 ('temporary password', v['must_change_password'])) if on]
        print(f"{u['id']:>4}  {v['role']:<5}  {v['email']:<40} {v['name']}"
              + (f"   [{', '.join(flags)}]" if flags else ''))


def set_password(email):
    user = find(email)
    store.set_password(user['id'], passwords.hash_password(ask_password(user['email'])),
                       must_change=False, reason='admin')
    print(f"Password set for {user['email']}; their other sessions have ended.")


def unlock(email):
    user = find(email)
    store.update_user(user['id'], failed_logins=0, locked_until=None)
    print(f"{user['email']} unlocked.")


COMMANDS = {'create-admin': create_admin, 'list': list_users,
            'set-password': set_password, 'unlock': unlock}

if __name__ == '__main__':
    args = sys.argv[1:]
    if not args or args[0] not in COMMANDS:
        sys.exit(__doc__)
    try:
        COMMANDS[args[0]](*args[1:])
    except TypeError:
        sys.exit(__doc__)
    except (KeyboardInterrupt, EOFError):
        sys.exit('\nCancelled.')
