import React from 'react';
import { BookOpen, AlertTriangle, Users, Trophy, ClipboardCheck, Settings } from 'lucide-react';

export function InstructionsPage() {
  return (
    <div className="space-y-6 max-w-4xl">
      <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
        <BookOpen className="text-emerald-600" />
        Instructions & Guidelines
      </h2>

      <div className="bg-amber-50 border-l-4 border-amber-500 p-4 rounded-r-lg mb-6">
        <h3 className="font-bold text-amber-800 flex items-center gap-2">
          <AlertTriangle size={18} /> Important
        </h3>
        <p className="text-sm text-amber-700 mt-2 font-medium">
          Always provide correct information and use your own PRN. Do not attempt to bypass eligibility, department, registration, or team restrictions. Before submitting any registration, invitation, or team request, carefully review all information.
        </p>
        <p className="text-sm text-amber-700 mt-2 font-medium">
          If you encounter an error, incorrect student information, wrong department, incorrect registration, or unexpected invitation, contact the administrator/event coordinator instead of creating another account or using another student's details.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* General & Department */}
        <div className="space-y-6">
          <div className="card bg-white p-5 rounded-xl shadow-sm border border-gray-100">
            <h3 className="font-bold text-lg text-emerald-800 border-b border-gray-100 pb-2 mb-3">General Instructions</h3>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-gray-600">
              <li>Log in using your registered account.</li>
              <li>Keep your PRN, name, department, and personal details correct and up to date.</li>
              <li>Always use your own PRN while registering for an event or joining a team.</li>
              <li>Do not use another student's PRN or account.</li>
              <li>Check all event details, rules, dates, venues, and eligibility requirements before registering.</li>
              <li>Complete registrations before the specified deadline.</li>
              <li>Once registered, check your registration status regularly.</li>
              <li>Contact the administrator if your student information is incorrect.</li>
            </ul>
          </div>

          <div className="card bg-white p-5 rounded-xl shadow-sm border border-gray-100">
            <h3 className="font-bold text-lg text-emerald-800 border-b border-gray-100 pb-2 mb-3 flex items-center gap-2">
              <Users size={18} /> Department Rules
            </h3>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-gray-600">
              <li>Your PRN is linked to your student profile and department.</li>
              <li>Department information is used to determine your eligibility for teams, events, and competitions.</li>
              <li>You can only join a team or group if you satisfy the department and event eligibility requirements.</li>
              <li>A student from another department cannot join a restricted team/group.</li>
              <li>Do not try to bypass department restrictions or register using another student's details.</li>
            </ul>
          </div>
        </div>

        {/* Sports & Arts */}
        <div className="space-y-6">
          <div className="card bg-white p-5 rounded-xl shadow-sm border border-gray-100 border-t-4 border-t-blue-500">
            <h3 className="font-bold text-lg text-blue-800 border-b border-gray-100 pb-2 mb-3">Sports Instructions</h3>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-gray-600">
              <li>Select the sport/event you want to participate in.</li>
              <li>For team-based sports, the captain should create the team according to the available rules.</li>
              <li>Team members should be added using their valid PRN.</li>
              <li>Before sending an invitation, verify that the correct student has been selected.</li>
              <li>Invited students must review the invitation and <strong>Accept</strong> or <strong>Reject</strong> it.</li>
              <li>A student becomes a team member only after accepting the invitation.</li>
              <li>Students cannot join teams that they are not eligible for.</li>
              <li>Check the final team/member list before the registration deadline.</li>
            </ul>
          </div>

          <div className="card bg-white p-5 rounded-xl shadow-sm border border-gray-100 border-t-4 border-t-fuchsia-500">
            <h3 className="font-bold text-lg text-fuchsia-800 border-b border-gray-100 pb-2 mb-3">Arts Instructions</h3>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-gray-600">
              <li>Select the appropriate Arts event/category.</li>
              <li>Check whether the event is individual or team/group based.</li>
              <li>Enter the required participant details correctly.</li>
              <li>For group events, make sure all members are eligible before submitting the registration.</li>
              <li>Do not register the same participant multiple times unless the event rules allow it.</li>
              <li>Follow the event-specific rules provided by the organizers.</li>
            </ul>
          </div>
        </div>
      </div>

      <div className="card bg-white p-5 rounded-xl shadow-sm border border-gray-100 mt-6">
        <h3 className="font-bold text-lg text-emerald-800 border-b border-gray-100 pb-2 mb-4 flex items-center gap-2">
          <ClipboardCheck size={18} /> Registration & Invitations
        </h3>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <h4 className="font-semibold text-gray-800 mb-2">Individual Event Registration</h4>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-gray-600">
              <li>Select the event you want to participate in.</li>
              <li>Verify the event eligibility before registering.</li>
              <li>Submit your registration using your own student details.</li>
              <li>Review the information before confirming.</li>
              <li>After registration, check whether your registration has been approved or rejected.</li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-gray-800 mb-2">Team / Group Registration</h4>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-gray-600">
              <li>The captain or authorized member should create the team/group.</li>
              <li>Add members using their valid PRN.</li>
              <li>Make sure every member is eligible for the selected event.</li>
              <li>Members should accept invitations before they are considered part of the team.</li>
              <li>Do not add students without their knowledge or approval.</li>
              <li>Check the final team list before submitting.</li>
            </ul>
          </div>
        </div>

        <div className="mt-6 bg-gray-50 p-4 rounded-lg border border-gray-200">
          <h4 className="font-bold text-violet-700 mb-2">Invitations</h4>
          <p className="text-sm text-gray-700 mb-2 font-medium">When you receive an invitation:</p>
          <ol className="list-decimal pl-5 space-y-1 text-sm text-gray-700 font-medium">
            <li>Open the invitation.</li>
            <li>Check the team/group name.</li>
            <li>Check the event/sport.</li>
            <li>Check the department.</li>
            <li>Check the captain/organizer details.</li>
            <li>Select <strong>Accept</strong> if you want to participate.</li>
            <li>Select <strong>Reject</strong> if you do not want to participate.</li>
          </ol>
          <p className="text-sm text-gray-500 italic mt-3">
            Do not accept an invitation if the details are incorrect. Contact the administrator if you receive an unexpected or incorrect invitation.
          </p>
        </div>
      </div>

      <div className="card bg-white p-5 rounded-xl shadow-sm border border-gray-100 mt-6">
        <h3 className="font-bold text-lg text-emerald-800 border-b border-gray-100 pb-2 mb-4 flex items-center gap-2">
          <Trophy size={18} /> Participation, Scoring & Results
        </h3>
        
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <h4 className="font-semibold text-gray-800 mb-2">Event Participation</h4>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-gray-600">
              <li>Check the event schedule regularly.</li>
              <li>Arrive at the specified venue on time.</li>
              <li>Carry your required student/registration identification if requested.</li>
              <li>Follow the instructions given by organizers.</li>
              <li>Follow the rules of the particular sport, art, or event.</li>
              <li>Any violation of event rules may result in disqualification according to organizer policy.</li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-gray-800 mb-2">Judging & Scoring</h4>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-gray-600">
              <li>Judges will evaluate participants according to the rules and criteria defined for the event.</li>
              <li>Students should not attempt to modify or interfere with scores.</li>
              <li>Once results are published, check your score/result from the Results section.</li>
              <li>For questions regarding scores, contact the event administrator or authorized judge.</li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-gray-800 mb-2">Results, Points & Certificates</h4>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-gray-600">
              <li>Check the Results section to view published results.</li>
              <li>Points are calculated according to the competition rules configured by the organizers.</li>
              <li>Team and individual achievements may contribute to department/house points depending on the event rules.</li>
              <li>If you believe a result or point calculation is incorrect, report it to the administrator.</li>
              <li>Check the Certificates section after results have been finalized.</li>
              <li>Download/view your certificate when it becomes available.</li>
              <li>Make sure your name, PRN, department, event, and achievement are correct.</li>
              <li>Report incorrect certificate information to the administrator.</li>
            </ul>
          </div>
        </div>
      </div>

      <div className="card bg-white p-5 rounded-xl shadow-sm border border-gray-100 mt-6 border-t-4 border-t-slate-800">
        <h3 className="font-bold text-lg text-slate-800 border-b border-gray-100 pb-2 mb-4 flex items-center gap-2">
          <Settings size={18} /> Admin / Organizer Instructions
        </h3>
        
        <ul className="list-disc pl-5 space-y-1.5 text-sm text-gray-600">
          <li>Verify student information before approving registrations.</li>
          <li>Verify PRN and department details.</li>
          <li>Check team/group eligibility.</li>
          <li>Do not manually bypass department or event restrictions.</li>
          <li>Review pending invitations and registrations.</li>
          <li>Ensure event schedules and rules are clearly communicated.</li>
          <li>Verify scores and results before publishing.</li>
          <li>Ensure certificates contain the correct student and event information.</li>
        </ul>
      </div>
    </div>
  );
}
