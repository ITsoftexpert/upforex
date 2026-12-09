// Refresh existing disk checks after this frontend job frees its temporary workspace.
// Keep configured thresholds and operator offline decisions intact.
import hudson.model.Run
import hudson.model.TaskListener
import hudson.model.listeners.RunListener
import hudson.node_monitors.AbstractDiskSpaceMonitor
import hudson.node_monitors.NodeMonitor

class UpforexFrontendDiskMonitorRefresh extends RunListener<Run> {
    UpforexFrontendDiskMonitorRefresh() { super(Run.class) }
    @Override
    void onCompleted(Run run, TaskListener listener) {
        if (run.parent.fullName != 'Prod-Upforex-Frontend-Portal') return
        try {
            NodeMonitor.getAll().findAll { it instanceof AbstractDiskSpaceMonitor }.each { it.triggerUpdate() }
            listener.logger.println('Requested fresh Jenkins disk checks after frontend cleanup; all safety thresholds remain unchanged.')
        } catch (Exception error) {
            listener.error('Disk monitor refresh could not be requested: ' + error.class.simpleName)
        }
    }
}
if (!RunListener.all().any { it.class.name == 'UpforexFrontendDiskMonitorRefresh' }) {
    RunListener.all().add(new UpforexFrontendDiskMonitorRefresh())
}
