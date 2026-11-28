import json
import subprocess
from datetime import datetime, timezone

def archive_event(event_data, repo_path="/home/pi/earthquake-station"):
    events_file = f"{repo_path}/data/events.json"
    
    with open(events_file, "r") as f:
        history = json.load(f)
        
    event_data["archived_utc"] = datetime.now(timezone.utc).isoformat()
    history.insert(0, event_data)
    
    with open(events_file, "w") as f:
        json.dump(history[:500], f, indent=2)
        
    subprocess.run(["git", "-C", repo_path, "add", "data/events.json"], check=True)
    subprocess.run(["git", "-C", repo_path, "commit", "-m", f"Log event {event_data['id']}"], check=True)
    subprocess.run(["git", "-C", repo_path, "push"], check=True)
