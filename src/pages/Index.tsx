import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Upload, FileText, Download, CheckCircle, XCircle, AlertCircle } from 'lucide-react';
import { ResumeUpload } from '@/components/ResumeUpload';
import { JobRequirements } from '@/components/JobRequirements';
import { AnalysisResults } from '@/components/AnalysisResults';
import { useToast } from '@/hooks/use-toast';
import { extractTextFromPDF } from '@/lib/pdfParser';

export interface ResumeFile {
  id: string;
  file: File;
  name: string;
  status: 'pending' | 'analyzing' | 'matched' | 'rejected';
  analysis?: ResumeAnalysis;
}

export interface ResumeAnalysis {
  skillMatch: { score: number; details: string[]; matched: string[]; missing: string[] };
  experience: { score: number; details: string; totalMonths: number; requiredMonths: number; rawBlock: string };
  education: { score: number; details: string };
  projects: { score: number; details: string[]; rawBlock: string };
  certifications: { score: number; details: string[] };
  location: { score: number; details: string };
  overallScore: number;
  passed: boolean;
}

export interface JobRequirement {
  skills: string[];
  experience: string;
  education: string;
  certifications: string[];
  location: string;
  workType: string;
}

const Index = () => {
  const [resumes, setResumes] = useState<ResumeFile[]>([]);
  const [jobRequirements, setJobRequirements] = useState<JobRequirement | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const { toast } = useToast();

  const handleFileUpload = (files: File[]) => {
    if (resumes.length + files.length > 10) {
      toast({
        title: "Upload limit exceeded",
        description: "You can only upload up to 10 resumes at once.",
        variant: "destructive"
      });
      return;
    }

    const newResumes: ResumeFile[] = files.map(file => ({
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      file,
      name: file.name,
      status: 'pending'
    }));

    setResumes(prev => [...prev, ...newResumes]);
    toast({
      title: "Files uploaded successfully",
      description: `${files.length} resume(s) ready for analysis.`
    });
  };

  const analyzeResume = async (resume: File): Promise<ResumeAnalysis> => {
    const resumeText = await extractTextFromPDF(resume);
    const text = resumeText.toLowerCase();
    const req = jobRequirements!;

    // --- Skill Match ---
    // Normalize a skill token: lowercase, remove dots/spaces/hyphens so
    // "Node.js" == "nodejs", "node js", "node-js" all match
    const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const normalizedResumeTokens = text
      .split(/\s+/)                          // split on whitespace
      .map(normalize)                        // normalize each token
      .filter(t => t.length > 0);
    // Also keep the full normalized resume text for multi-word skills
    const normalizedResumeText = normalize(text);

    const matched: string[] = [];
    const missing: string[] = [];
    req.skills.forEach(skill => {
      const normSkill = normalize(skill);
      // Match if: normalized token exists OR normalized full-text contains it
      const found = normalizedResumeTokens.includes(normSkill) ||
                    normalizedResumeText.includes(normSkill);
      (found ? matched : missing).push(skill);
    });
    const skillScore = req.skills.length > 0 ? Math.round((matched.length / req.skills.length) * 100) : 0;

    // --- Experience ---
    // Parse required months from strings like "3-5 years", "2+ years", "6 months", "0-1 years"
    const reqMonthsFromYears = req.experience.match(/(\d+)\s*(?:\+|-)\s*(?:\d+\s*)?year/i);
    const reqMonthsFromMonths = req.experience.match(/(\d+)\s*month/i);
    const reqYearsSimple = req.experience.match(/(\d+)/); 
    let requiredMonths = 0;
    if (reqMonthsFromMonths) {
      requiredMonths = parseInt(reqMonthsFromMonths[1]);
    } else if (reqMonthsFromYears) {
      requiredMonths = parseInt(reqMonthsFromYears[1]) * 12;
    } else if (reqYearsSimple) {
      requiredMonths = parseInt(reqYearsSimple[1]) * 12;
    }

    // Normalize dashes: replace en-dash, em-dash, and 'to' with a standard separator
    const normalizedText = resumeText.replace(/[\u2013\u2014]/g, '-').replace(/\bto\b/gi, '-');
    const monthMap: Record<string, number> = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11 };
    let totalMonths = 0;
    let m: RegExpExecArray | null;

    // Pattern 1: "Jan 2019 - Mar 2022" or "January 2019 - March 2022"
    const fullDatePattern = /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{4})\s*-\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{4}|present|current|till date|today)/gi;
    const usedRanges = new Set<string>();
    while ((m = fullDatePattern.exec(normalizedText)) !== null) {
      const key = m[0];
      if (usedRanges.has(key)) continue;
      usedRanges.add(key);
      const startMon = monthMap[m[1].toLowerCase().slice(0,3)] ?? 0;
      const startYr = parseInt(m[2]);
      const endRaw = m[4].toLowerCase();
      const isPresent = /present|current|till|today/.test(endRaw);
      const endYr = isPresent ? new Date().getFullYear() : parseInt(m[4]);
      const endMon = isPresent ? new Date().getMonth() : (monthMap[m[3].toLowerCase().slice(0,3)] ?? 11);
      totalMonths += Math.max(0, (endYr - startYr) * 12 + (endMon - startMon));
    }

    // Pattern 2: "2019 - 2022" or "2020 - Present" (year only)
    if (totalMonths === 0) {
      const yearPattern = /\b(\d{4})\s*-\s*(\d{4}|present|current|till date|today)\b/gi;
      while ((m = yearPattern.exec(normalizedText)) !== null) {
        const startYr = parseInt(m[1]);
        const endRaw = m[2].toLowerCase();
        const isPresent = /present|current|till|today/.test(endRaw);
        const endYr = isPresent ? new Date().getFullYear() : parseInt(m[2]);
        if (startYr >= 1980 && startYr <= new Date().getFullYear()) {
          totalMonths += Math.max(0, (endYr - startYr) * 12);
        }
      }
    }

    const expScore = requiredMonths > 0
      ? Math.min(100, Math.round((totalMonths / requiredMonths) * 100))
      : totalMonths > 0 ? 80 : 40;
    const expDetails = totalMonths > 0
      ? `Found ~${totalMonths >= 12 ? `${Math.floor(totalMonths/12)}yr ${totalMonths%12}mo` : `${totalMonths}mo`} of experience.`
      : 'No clear date ranges found in resume.';

    // Extract raw experience section for popup
    const expSectionBoundary = /\b(education|skills|certifications?|projects?|summary|objective|contact|references?|achievements?|awards?|languages?|interests?|hobbies|volunteer|publications?|courses?)\s*[:\n]/i;
    const expHeaderIdx = resumeText.search(/\b(work\s+experience|experience|employment|work\s+history)\b/i);
    let rawExpBlock = '';
    if (expHeaderIdx !== -1) {
      const afterExpHeader = resumeText.slice(expHeaderIdx).replace(/^(work\s+experience|experience|employment|work\s+history)\s*[:\-]?\s*/i, '');
      const nextExpSection = afterExpHeader.search(expSectionBoundary);
      rawExpBlock = (nextExpSection !== -1 ? afterExpHeader.slice(0, nextExpSection) : afterExpHeader.slice(0, 4000)).trim();
    }

    // --- Education ---
    // Broad keyword list covering abbreviations and variations
    const eduKeywords = [
      'bachelor', 'b.sc', 'b.s.', 'bs ', 'b.e.', 'b.e ', 'be ', 'b.tech', 'btech', 'b.a.',
      'master', 'm.sc', 'm.s.', 'ms ', 'm.e.', 'm.e ', 'me ', 'm.tech', 'mtech', 'm.a.',
      'phd', 'ph.d', 'doctorate', 'mba', 'diploma', 'degree', 'graduate', 'university',
      'college', 'institute', 'engineering', 'science', 'technology', 'computer science'
    ];
    const eduFound = eduKeywords.some(k => text.includes(k.toLowerCase()));
    // Check if any word from the requirement appears in the resume
    const reqEduWords = req.education.toLowerCase().split(/\s+/).filter(w => w.length > 3);
    const eduWordMatch = reqEduWords.some(w => text.includes(w));
    const eduScore = (eduFound && eduWordMatch) ? 90 : eduFound ? 70 : eduWordMatch ? 60 : 20;
    const eduDetails = eduScore >= 90 ? 'Education matches requirements.'
      : eduScore >= 70 ? 'Education qualifications found in resume.'
      : eduScore >= 60 ? 'Partial education match found.'
      : 'No education details detected.';

    // --- Projects ---
    // Extract the full projects section text as-is from the resume.
    // pdfjs gives flat space-separated text, so we locate the section header
    // and grab everything until the next known section heading.
    const sectionBoundary = /\b(work experience|experience|education|skills|certifications?|work history|employment|summary|objective|contact|references?|achievements?|awards?|languages?|interests?|hobbies|volunteer|publications?|courses?)\s*[:\n]/i;

    const projectHeaderIdx = resumeText.search(/\bprojects?\b/i);
    let rawProjectBlock = '';

    if (projectHeaderIdx !== -1) {
      const afterHeader = resumeText.slice(projectHeaderIdx).replace(/^projects?\s*[:\-]?\s*/i, '');
      const nextSection = afterHeader.search(sectionBoundary);
      rawProjectBlock = (nextSection !== -1 ? afterHeader.slice(0, nextSection) : afterHeader.slice(0, 4000)).trim();
    }

    const hasProjects = projectHeaderIdx !== -1 || text.includes('project');
    const projectScore = rawProjectBlock.length > 50 ? 80 : hasProjects ? 40 : 20;
    const projectDetails = rawProjectBlock.length > 50
      ? ['Projects section found — click View Projects for details.']
      : hasProjects ? ['Projects mentioned but section not clearly delimited.'] : ['No projects section found.'];

    // --- Certifications ---
    // Word-level matching: check if any significant word from cert name appears in resume
    const certMatched: string[] = [];
    const certMissing: string[] = [];
    req.certifications.forEach(cert => {
      const certWords = cert.toLowerCase().split(/\s+/).filter(w => w.length > 2);
      const anyWordFound = certWords.some(w => text.includes(w));
      (anyWordFound ? certMatched : certMissing).push(cert);
    });
    const hasCertSection = /certif|licen|credential/i.test(text);
    const certScore = req.certifications.length > 0
      ? Math.round((certMatched.length / req.certifications.length) * 100)
      : hasCertSection ? 70 : 50;
    const certDetails = req.certifications.length > 0
      ? [...certMatched.map(c => `${c}: Found`), ...certMissing.map(c => `${c}: Missing`)]
      : [hasCertSection ? 'Certifications section detected.' : 'No certifications found.'];

    // --- Location ---
    const locScore = !req.location || req.location.toLowerCase() === 'any'
      ? 100
      : text.includes(req.location.toLowerCase()) || req.workType?.toLowerCase().includes('remote')
        ? 90 : 50;
    const locDetails = locScore === 100 ? 'No location restriction.' : locScore === 90 ? 'Location compatible.' : 'Location may not match.';

    // --- Overall Score (weighted) ---
    const overallScore = Math.round(
      skillScore * 0.30 +
      expScore * 0.25 +
      eduScore * 0.20 +
      projectScore * 0.15 +
      certScore * 0.05 +
      locScore * 0.05
    );

    return {
      skillMatch: { score: skillScore, details: [...matched.map(s => `${s}: Found`), ...missing.map(s => `${s}: Missing`)], matched, missing },
      experience: { score: expScore, details: expDetails, totalMonths, requiredMonths, rawBlock: rawExpBlock },
      education: { score: eduScore, details: eduDetails },
      projects: { score: projectScore, details: projectDetails, rawBlock: rawProjectBlock },
      certifications: { score: certScore, details: certDetails },
      location: { score: locScore, details: locDetails },
      overallScore,
      passed: overallScore >= 75
    };
  };

  const handleRemoveFile = (id: string) => {
    setResumes(prev => prev.filter(r => r.id !== id));
  };

  const handleAnalyzeAll = async () => {
    if (!jobRequirements) {
      toast({
        title: "Job requirements missing",
        description: "Please set job requirements before analyzing resumes.",
        variant: "destructive"
      });
      return;
    }

    setIsAnalyzing(true);
    setAnalysisProgress(0);

    const totalResumes = resumes.length;
    let completedCount = 0;

    for (let i = 0; i < resumes.length; i++) {
      const resume = resumes[i];
      
      setResumes(prev => prev.map(r => 
        r.id === resume.id ? { ...r, status: 'analyzing' } : r
      ));

      const analysis = await analyzeResume(resume.file);
      
      setResumes(prev => prev.map(r => 
        r.id === resume.id 
          ? { 
              ...r, 
              status: analysis.passed ? 'matched' : 'rejected',
              analysis 
            } 
          : r
      ));

      completedCount++;
      setAnalysisProgress((completedCount / totalResumes) * 100);
    }

    setIsAnalyzing(false);
    toast({
      title: "Analysis completed",
      description: `${resumes.filter(r => r.analysis?.passed).length} resumes matched the requirements.`
    });
  };

  const generateExcel = (type: 'matched' | 'rejected') => {
    const filteredResumes = resumes.filter(r => 
      type === 'matched' ? r.analysis?.passed : r.analysis && !r.analysis.passed
    );

    if (filteredResumes.length === 0) {
      toast({
        title: "No data to export",
        description: `No ${type} resumes found.`,
        variant: "destructive"
      });
      return;
    }

    // Simulate Excel generation
    const csvContent = [
      ['Name', 'Overall Score', 'Skill Match', 'Experience (yrs)', 'Required (yrs)', 'Education', 'Projects', 'Certifications', 'Location', 'Status'].join(','),
      ...filteredResumes.map(resume => [
        resume.name,
        resume.analysis?.overallScore || 0,
        resume.analysis?.skillMatch.score || 0,
        resume.analysis?.experience.totalMonths ? (resume.analysis.experience.totalMonths / 12).toFixed(1) : 0,
        resume.analysis?.experience.requiredMonths ? (resume.analysis.experience.requiredMonths / 12).toFixed(1) : 0,
        resume.analysis?.education.score || 0,
        resume.analysis?.projects.score || 0,
        resume.analysis?.certifications.score || 0,
        resume.analysis?.location.score || 0,
        type
      ].join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', `${type}_resumes.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast({
      title: "Excel file generated",
      description: `${type} resumes exported successfully.`
    });
  };

  const matchedCount = resumes.filter(r => r.analysis?.passed).length;
  const rejectedCount = resumes.filter(r => r.analysis && !r.analysis.passed).length;

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-4">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="text-center space-y-4">
          <h1 className="text-4xl font-bold text-gray-900">
            Resume Analysis System
          </h1>
          <p className="text-lg text-gray-600 max-w-2xl mx-auto">
            Upload up to 10 resumes and analyze them against job requirements with our comprehensive 8-aspect scoring system.
          </p>
        </div>

        {/* Main Content */}
        <Tabs defaultValue="upload" className="space-y-6">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="upload" className="flex items-center gap-2">
              <Upload className="h-4 w-4" />
              Upload
            </TabsTrigger>
            <TabsTrigger value="requirements" className="flex items-center gap-2">
              <FileText className="h-4 w-4" />
              Requirements
            </TabsTrigger>
            <TabsTrigger value="analysis" className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4" />
              Analysis
            </TabsTrigger>
            <TabsTrigger value="results" className="flex items-center gap-2">
              <Download className="h-4 w-4" />
              Results
            </TabsTrigger>
          </TabsList>

          <TabsContent value="upload">
            <ResumeUpload 
              onFileUpload={handleFileUpload}
              onRemoveFile={handleRemoveFile}
              uploadedFiles={resumes}
              maxFiles={10}
            />
          </TabsContent>

          <TabsContent value="requirements">
            <JobRequirements 
              onRequirementsSet={setJobRequirements}
              requirements={jobRequirements}
            />
          </TabsContent>

          <TabsContent value="analysis">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <AlertCircle className="h-5 w-5" />
                  Resume Analysis
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                {resumes.length === 0 ? (
                  <div className="text-center py-8 text-gray-500">
                    No resumes uploaded yet. Please upload resumes first.
                  </div>
                ) : !jobRequirements ? (
                  <div className="text-center py-8 text-gray-500">
                    Please set job requirements before starting analysis.
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <div className="space-y-1">
                        <p className="text-sm text-gray-600">
                          {resumes.length} resume(s) ready for analysis
                        </p>
                        {isAnalyzing && (
                          <Progress value={analysisProgress} className="w-64" />
                        )}
                      </div>
                      <Button 
                        onClick={handleAnalyzeAll}
                        disabled={isAnalyzing}
                        size="lg"
                      >
                        {isAnalyzing ? 'Analyzing...' : 'Start Analysis'}
                      </Button>
                    </div>

                    <div className="grid gap-4">
                      {resumes.map((resume) => (
                        <div key={resume.id} className="flex items-center justify-between p-4 border rounded-lg">
                          <div className="flex items-center gap-3">
                            <FileText className="h-5 w-5 text-gray-500" />
                            <span className="font-medium">{resume.name}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            {resume.status === 'pending' && (
                              <Badge variant="secondary">Pending</Badge>
                            )}
                            {resume.status === 'analyzing' && (
                              <Badge variant="outline">Analyzing...</Badge>
                            )}
                            {resume.status === 'matched' && (
                              <Badge variant="default" className="bg-green-500">
                                <CheckCircle className="h-3 w-3 mr-1" />
                                Matched
                              </Badge>
                            )}
                            {resume.status === 'rejected' && (
                              <Badge variant="destructive">
                                <XCircle className="h-3 w-3 mr-1" />
                                Rejected
                              </Badge>
                            )}
                            {resume.analysis && (
                              <span className="text-sm text-gray-500">
                                Score: {resume.analysis.overallScore}%
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="results">
            <div className="space-y-6">
              {/* Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card>
                  <CardContent className="p-6">
                    <div className="flex items-center gap-3">
                      <CheckCircle className="h-8 w-8 text-green-500" />
                      <div>
                        <p className="text-2xl font-bold text-green-600">{matchedCount}</p>
                        <p className="text-sm text-gray-600">Matched Resumes</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-6">
                    <div className="flex items-center gap-3">
                      <XCircle className="h-8 w-8 text-red-500" />
                      <div>
                        <p className="text-2xl font-bold text-red-600">{rejectedCount}</p>
                        <p className="text-sm text-gray-600">Rejected Resumes</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-6">
                    <div className="flex items-center gap-3">
                      <FileText className="h-8 w-8 text-blue-500" />
                      <div>
                        <p className="text-2xl font-bold text-blue-600">{resumes.length}</p>
                        <p className="text-sm text-gray-600">Total Resumes</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Export Buttons */}
              <Card>
                <CardHeader>
                  <CardTitle>Export Results</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap gap-4">
                    <Button 
                      onClick={() => generateExcel('matched')}
                      disabled={matchedCount === 0}
                      className="bg-green-600 hover:bg-green-700"
                    >
                      <Download className="h-4 w-4 mr-2" />
                      Export Matched Resumes ({matchedCount})
                    </Button>
                    <Button 
                      onClick={() => generateExcel('rejected')}
                      disabled={rejectedCount === 0}
                      variant="outline"
                    >
                      <Download className="h-4 w-4 mr-2" />
                      Export Rejected Resumes ({rejectedCount})
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* Detailed Results */}
              <AnalysisResults resumes={resumes} />
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

export default Index;
